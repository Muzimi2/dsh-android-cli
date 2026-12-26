# Third-party notices

The three Agent Skills under `skills/` are adapted from Google's official
`android-cli-plugin` for Antigravity. That plugin identifies itself as
Apache-2.0 licensed in its `plugin.json` (version `1.0.16625370`). The adapted
files keep the original instructions and add DSH-specific paths, sidecar
discovery and conversation-header guidance.

Original capabilities come from Google's Android CLI and its
`android-cli-plugin`:

- https://developer.android.com/tools/agents/android-cli
- https://goo.gle/android-cli

This DSH port does not bundle Google's Android CLI or its sidecars pack. It
calls the `android` program installed on the user's machine and downloads the
official sidecars through that CLI when needed.
