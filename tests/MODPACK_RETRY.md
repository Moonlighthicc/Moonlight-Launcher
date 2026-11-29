# Modpack retry regression scenarios

Run against both a Modrinth and a CurseForge pack with at least two files.
Use a test server or network fault injection to let one file finish and fail
another after its internal retries. Record requests per file.

1. Check that the same queue row shows the error and available progress after
   more than two minutes, after collapsing and reopening the queue, and after
   reloading the UI without restarting the launcher process.
2. Restore the failed endpoint and click Retry twice quickly. Verify only one
   additional attempt starts, the finished file receives no second GET, and
   the original instance is used. Verify the downloaded archive is not fetched
   again and its avatar is not requested again.
3. After failure, click Cancel instead. Verify the unfinished instance and its
   staging directory are removed, the queue row disappears, and previously
   installed instances and shared runtime files are untouched.
4. Make only the inventory write fail; repair the destination and retry. Verify
   no mod GET occurs during the retry.
5. Before any mod GET, serve a working avatar, serve a response that never
   finishes, and try without an avatar URL. Verify early display in the first
   case and fallback in the other two. Cancel during a stalled avatar request
   and verify that no mod request starts.
6. Check the Retry and Resuming labels in Russian and English. Switch locale
   and reopen the queue while a failed task is waiting.

Current scope: retry begins after the archive is available and an instance has
been created. A failed or partial individual transfer can restart from byte zero;
no cross-process or HTTP Range resumption is expected.
