// Copyright (C) 2026 Santiagolxx, Notstaff and moonlauncher contributors
// SPDX-License-Identifier: GPL-3.0-only
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::Digest;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::MinecraftUser;

/// Timeout for token validation so a bad connection cannot hang the launch.
const VALIDATE_TIMEOUT: Duration = Duration::from_secs(10);

const DEFAULT_TIMEOUT: Duration = Duration::from_secs(15);

// ── Public types ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilServerInfo {
    pub server_name: String,
    pub skin_domains: Vec<String>,
    pub signature_publickey: Option<String>,
    pub non_email_login: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilProfile {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilUser {
    pub id: String,
    #[serde(default)]
    pub properties: Vec<YggdrasilProperty>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilProperty {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Deserialize)]
struct YggdrasilAuthResponse {
    #[serde(rename = "accessToken")]
    access_token: String,
    #[serde(rename = "clientToken")]
    client_token: String,
    #[serde(default, rename = "availableProfiles")]
    available_profiles: Vec<YggdrasilProfile>,
    #[serde(rename = "selectedProfile")]
    selected_profile: Option<YggdrasilProfile>,
    #[serde(default)]
    #[allow(dead_code)]
    user: Option<YggdrasilUser>,
}

#[derive(Debug, Clone, Deserialize)]
struct YggdrasilMetadataResponse {
    #[serde(default)]
    skin_domains: Vec<String>,
    #[serde(default, rename = "signaturePublickey")]
    signature_publickey: Option<String>,
    #[serde(default)]
    meta: Option<YggdrasilMeta>,
}

#[derive(Debug, Clone, Deserialize)]
struct YggdrasilMeta {
    #[serde(default, rename = "serverName")]
    server_name: Option<String>,
    #[serde(default)]
    feature: Option<YggdrasilFeatures>,
}

#[derive(Debug, Clone, Deserialize)]
struct YggdrasilFeatures {
    #[serde(default, rename = "non_email_login")]
    non_email_login: bool,
}

// ── YggdrasilAuth ───────────────────────────────────────────────────────────

pub struct YggdrasilAuth {
    client: Client,
}

impl Default for YggdrasilAuth {
    fn default() -> Self {
        Self::new()
    }
}

impl YggdrasilAuth {
    pub fn new() -> Self {
        let client = Client::builder()
            .timeout(DEFAULT_TIMEOUT)
            .user_agent("moonlauncher/2.0")
            .build()
            .expect("Failed to create HTTP client");

        Self { client }
    }

    /// Resolve API Location Indication (ALI) — converts a user-provided URL
    /// into the actual Yggdrasil API root.
    pub async fn resolve_api_url(&self, input: &str) -> Result<String, String> {
        let url = ensure_https(input);

        let response = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("Failed to connect to {}: {}", url, e))?;

        // Follow redirects and check for ALI header
        let headers = response.headers().clone();
        if let Some(ali) = headers.get("x-authlib-injector-api-location") {
            let ali_str = ali.to_str().unwrap_or("");
            if !ali_str.is_empty() {
                let resolved = resolve_relative_url(&url, ali_str);
                if resolved != url {
                    return Ok(resolved);
                }
            }
        }

        Ok(url)
    }

    /// Fetch API metadata from the Yggdrasil server root.
    pub async fn fetch_metadata(&self, api_root: &str) -> Result<YggdrasilServerInfo, String> {
        let url = normalize_url(api_root);

        let response = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("Failed to fetch metadata from {}: {}", url, e))?;

        let metadata: YggdrasilMetadataResponse = response
            .json()
            .await
            .map_err(|e| format!("Invalid metadata response: {}", e))?;

        let server_name = metadata
            .meta
            .as_ref()
            .and_then(|m| m.server_name.clone())
            .unwrap_or_else(|| "Unknown Server".to_string());

        let non_email_login = metadata
            .meta
            .as_ref()
            .and_then(|m| m.feature.as_ref())
            .map(|f| f.non_email_login)
            .unwrap_or(false);

        Ok(YggdrasilServerInfo {
            server_name,
            skin_domains: metadata.skin_domains,
            signature_publickey: metadata.signature_publickey,
            non_email_login,
        })
    }

    /// Authenticate with username and password.
    pub async fn authenticate(
        &self,
        api_root: &str,
        username: &str,
        password: &str,
    ) -> Result<MinecraftUser, String> {
        let url = format!("{}authserver/authenticate", normalize_url(api_root));

        let body = serde_json::json!({
            "agent": {
                "name": "Minecraft",
                "version": 1
            },
            "username": username,
            "password": password,
            "requestUser": true
        });

        let response = self
            .client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Authentication request failed: {}", e))?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            let error_msg = parse_yggdrasil_error(&error_text)
                .unwrap_or_else(|| format!("HTTP {}: {}", status, error_text));
            return Err(error_msg);
        }

        let auth_response: YggdrasilAuthResponse = response
            .json()
            .await
            .map_err(|e| format!("Invalid auth response: {}", e))?;

        if auth_response.selected_profile.is_some() {
            return build_user_from_response(auth_response, api_root);
        }

        // The game cannot join a server with an unbound token.
        let profile = auth_response
            .available_profiles
            .first()
            .ok_or_else(|| "No profiles available on this account".to_string())?;
        let bound = self
            .request_refresh(
                api_root,
                &auth_response.access_token,
                &auth_response.client_token,
                Some(profile),
            )
            .await?;
        checked_refresh_user(bound, api_root, &profile.id, &auth_response.client_token)
    }

    /// Refresh an existing access token.
    pub async fn refresh(
        &self,
        api_root: &str,
        access_token: &str,
        client_token: &str,
        profile_id: &str,
    ) -> Result<MinecraftUser, String> {
        // selectedProfile is only for binding a previously unbound token.
        let response = self
            .request_refresh(api_root, access_token, client_token, None)
            .await?;
        checked_refresh_user(response, api_root, profile_id, client_token)
    }

    async fn request_refresh(
        &self,
        api_root: &str,
        access_token: &str,
        client_token: &str,
        profile: Option<&YggdrasilProfile>,
    ) -> Result<YggdrasilAuthResponse, String> {
        let url = format!("{}authserver/refresh", normalize_url(api_root));
        let mut body = serde_json::json!({
            "accessToken": access_token,
            "clientToken": client_token,
            "requestUser": true
        });
        if let Some(profile) = profile {
            body["selectedProfile"] = serde_json::json!(profile);
        }

        let response = self
            .client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|_| "Refresh request failed".to_string())?;

        if !response.status().is_success() {
            return Err(format!(
                "Refresh request returned HTTP {}",
                response.status()
            ));
        }

        response
            .json()
            .await
            .map_err(|_| "Invalid refresh response".to_string())
    }

    /// Validate an access token.
    ///
    /// - `Ok(true)`: the server accepts the token.
    /// - `Ok(false)`: the server explicitly rejects it (401/403).
    /// - `Err(_)`: the server could not be reached or answered unexpectedly.
    ///   The token state is unknown, so the caller must not treat it as invalid.
    pub async fn validate(
        &self,
        api_root: &str,
        access_token: &str,
        client_token: &str,
    ) -> Result<bool, String> {
        let url = format!("{}authserver/validate", normalize_url(api_root));

        let body = serde_json::json!({
            "accessToken": access_token,
            "clientToken": client_token
        });

        let response = self
            .client
            .post(&url)
            .json(&body)
            .timeout(VALIDATE_TIMEOUT)
            .send()
            .await
            .map_err(|_| "Validate request failed".to_string())?;

        let status = response.status();
        if status.is_success() {
            Ok(true)
        } else if status == reqwest::StatusCode::UNAUTHORIZED
            || status == reqwest::StatusCode::FORBIDDEN
        {
            Ok(false)
        } else {
            Err(format!("Validate request returned HTTP {}", status))
        }
    }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

fn ensure_https(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{}", trimmed)
    }
}

fn normalize_url(url: &str) -> String {
    let mut s = url.to_string();
    if !s.ends_with('/') {
        s.push('/');
    }
    s
}

fn resolve_relative_url(base: &str, relative: &str) -> String {
    if relative.starts_with("http://") || relative.starts_with("https://") {
        return relative.to_string();
    }
    // Relative URL — resolve against base
    let base_clean = base.trim_end_matches('/');
    if relative.starts_with('/') {
        // Absolute path relative to origin
        if let Some(origin_end) = base_clean.find("://")
            && let Some(slash_pos) = base_clean[origin_end + 3..].find('/')
        {
            let origin = &base_clean[..origin_end + 3 + slash_pos];
            return format!("{}{}", origin, relative);
        }
        format!("{}{}", base_clean, relative)
    } else {
        format!("{}/{}", base_clean, relative)
    }
}

fn parse_yggdrasil_error(body: &str) -> Option<String> {
    #[derive(Deserialize)]
    struct YggError {
        error: Option<String>,
        #[serde(rename = "errorMessage")]
        error_message: Option<String>,
    }

    let err: YggError = serde_json::from_str(body).ok()?;
    match err.error_message {
        Some(msg) => Some(msg),
        None => err.error,
    }
}

fn build_user_from_response(
    resp: YggdrasilAuthResponse,
    api_root: &str,
) -> Result<MinecraftUser, String> {
    let profile = resp
        .selected_profile
        .as_ref()
        .ok_or_else(|| "The access token is not bound to a profile".to_string())?;
    if resp.access_token.trim().is_empty() || resp.client_token.trim().is_empty() {
        return Err("The authentication server returned an empty token".to_string());
    }

    Ok(MinecraftUser::yggdrasil(
        profile.name.clone(),
        profile.id.clone(),
        resp.access_token,
        resp.client_token,
        api_root.to_string(),
    ))
}

fn checked_refresh_user(
    response: YggdrasilAuthResponse,
    api_root: &str,
    profile_id: &str,
    client_token: &str,
) -> Result<MinecraftUser, String> {
    if response.client_token != client_token
        || !response
            .selected_profile
            .as_ref()
            .is_some_and(|profile| profile.id.eq_ignore_ascii_case(profile_id))
    {
        return Err("The refreshed session does not match the selected profile".to_string());
    }
    let mut user = build_user_from_response(response, api_root)?;
    user.uuid = profile_id.to_owned();
    Ok(user)
}

// ── Authlib Injector Download ───────────────────────────────────────────────

// Pin the upstream Java agent and its checksum; it runs inside the game JVM.
const AUTHLIB_INJECTOR_URL: &str =
    "https://authlib-injector.yushi.moe/artifact/56/authlib-injector-1.2.8.jar";
const AUTHLIB_INJECTOR_SHA256: &str =
    "9c7f4343e6c82034958ffb48c14a2cb0c85928be7283103ce17da00c6d5a7b10";

/// Download authlib-injector.jar to the shared directory if not already cached.
/// Returns the path to the JAR file.
pub async fn download_authlib_injector(shared_dir: &Path) -> Result<PathBuf, String> {
    ensure_authlib_injector(shared_dir, AUTHLIB_INJECTOR_URL, AUTHLIB_INJECTOR_SHA256).await
}

async fn ensure_authlib_injector(
    shared_dir: &Path,
    url: &str,
    expected_sha256: &str,
) -> Result<PathBuf, String> {
    let cache_dir = shared_dir.join("authlib-injector");
    let jar_path = cache_dir.join("authlib-injector.jar");

    if tokio::fs::read(&jar_path)
        .await
        .is_ok_and(|bytes| format!("{:x}", sha2::Sha256::digest(&bytes)) == expected_sha256)
    {
        return Ok(jar_path);
    }

    log::info!("Downloading authlib-injector from {url}");
    let client = Client::builder()
        .timeout(Duration::from_secs(60))
        .user_agent("moonlauncher/2.0")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download authlib-injector: {}", e))?;

    if !response.status().is_success() {
        return Err(format!(
            "Failed to download authlib-injector: HTTP {}",
            response.status()
        ));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Failed to read authlib-injector response: {}", e))?;

    let hash_hex = format!("{:x}", sha2::Sha256::digest(&bytes));
    if hash_hex != expected_sha256 {
        return Err(format!(
            "authlib-injector checksum mismatch: expected {expected_sha256}, got {hash_hex}"
        ));
    }

    // Stage beside the destination so a failed download/write never leaves a partial JAR.
    std::fs::create_dir_all(&cache_dir)
        .map_err(|e| format!("Failed to create cache directory: {}", e))?;
    let mut staged = tempfile::NamedTempFile::new_in(&cache_dir)
        .map_err(|e| format!("Failed to stage authlib-injector.jar: {e}"))?;
    staged
        .write_all(&bytes)
        .map_err(|e| format!("Failed to write authlib-injector.jar: {e}"))?;
    staged
        .persist(&jar_path)
        .map_err(|e| format!("Failed to install authlib-injector.jar: {e}"))?;

    log::info!("authlib-injector.jar downloaded and cached");
    Ok(jar_path)
}

#[cfg(test)]
mod injector_tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    async fn serve_once(body: &'static str) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/injector.jar", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                request.push(stream.read_u8().await.unwrap());
            }
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(response.as_bytes()).await.unwrap();
        });
        url
    }

    #[tokio::test]
    async fn downloads_into_moved_shared_directory_and_reuses_verified_cache() {
        let root = tempfile::tempdir().unwrap();
        let shared = root.path().join("moved game files");
        let hash = format!("{:x}", sha2::Sha256::digest(b"test jar"));
        let url = serve_once("test jar").await;
        let path = ensure_authlib_injector(&shared, &url, &hash).await.unwrap();
        assert_eq!(path, shared.join("authlib-injector/authlib-injector.jar"));
        assert_eq!(std::fs::read(&path).unwrap(), b"test jar");
        let cached = ensure_authlib_injector(&shared, "not a URL", &hash)
            .await
            .unwrap();
        assert_eq!(cached, path);

        std::fs::write(&path, b"partial old file").unwrap();
        let url = serve_once("wrong response").await;
        let error = ensure_authlib_injector(&shared, &url, &hash)
            .await
            .unwrap_err();
        assert!(error.contains("checksum mismatch"));
        assert_eq!(std::fs::read(&path).unwrap(), b"partial old file");

        let url = serve_once("test jar").await;
        assert_eq!(
            ensure_authlib_injector(&shared, &url, &hash).await.unwrap(),
            path
        );
        assert_eq!(std::fs::read(path).unwrap(), b"test jar");
    }
}

/// Fetch the Yggdrasil API metadata and return it as a Base64 string
/// suitable for the `-Dauthlibinjector.yggdrasil.prefetched` JVM argument.
pub async fn fetch_metadata_prefetch(api_root: &str) -> Result<String, String> {
    let url = normalize_url(api_root);
    let client = Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("moonlauncher/2.0")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch metadata from {}: {}", url, e))?;

    let body = response
        .text()
        .await
        .map_err(|e| format!("Failed to read metadata response: {}", e))?;

    use base64::Engine;
    let encoded = base64::engine::general_purpose::STANDARD.encode(body.as_bytes());
    Ok(encoded)
}
