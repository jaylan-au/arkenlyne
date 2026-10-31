# Release Notes

## Unreleased

### Added

- Added Translate And Rotate, with polar translation, optional rotation center, source-centroid fallback, and an option to translate the center.
- Added expression and decimal support for associative transform parameters, including dependency-driven updates.
- Added numeric versions to tools and save-time `toolVersions` metadata for tools used in a design; loading does not use this metadata.

### Changed

- Property inspector text and number fields apply on blur or Enter; other parameter controls apply on change.

### Fixed

- Fixed transform parameter editing so negative and fractional literal values can be entered.
