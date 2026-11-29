# Moonlight release provenance

Current status: not cleared for distribution under a replacement license.

The initial Windows path-based inventory on the updated Moonlight snapshot found
329 byte-identical files, 354 different files at matching paths, and 92 files with
no reference file at the same path. These are triage signals, not license findings.
The Windows inventory script reports individual paths; the separate SHA-256
script can also detect identical content under different filenames.

For each component that ships (application code, assets, tests/source releases,
bundled dependencies), record its path, author or upstream, upstream revision,
applicable license or permission, and the evidence supporting the classification.
Review modified files for retained upstream expression; neither a changed hash
nor a new filename establishes independent authorship. Keep standard license
texts, notices, and generated files separate from original application code in
the inventory. Do not delete license notices merely because they match.

Remove unneeded components with unresolved rights. For required ones, obtain
permission or implement against a behavior specification without copying upstream
code or assets. Use the download example as a UX reference only. Recheck the
distributable, dependency notices, and any history intended for publication
before changing release licensing. A separate repository does not waive GPL
obligations for code that remains covered.
