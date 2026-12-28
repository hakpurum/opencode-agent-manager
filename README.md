# OpenCode Agent Manager

Manage project and global OpenCode agent permissions from a dedicated VS Code view.

The extension shows agent Markdown files, edits their OpenCode V2 `permissions` frontmatter,
and supports English and Turkish UI.

![OpenCode Agent Manager permissions view](images/agent-manager-view.png)

## Features

- Browse project agents under `.opencode/agents/`.
- Browse global agents under `~/.config/opencode/agents/`.
- Apply `Read-only`, `Safe Developer`, and `Full Access` presets.
- Cycle wildcard actions through `allow`, `ask`, `deny`, and `default`.
- Add, cycle, and delete resource-specific rules.
- Preserve plugin-specific actions that are not part of the OpenCode core action list.
- Keep custom resource rules when applying a core permission preset.
- Open agent files directly from the tree.
- Refresh automatically when agent files change.

## Requirements

- VS Code 1.150.0 or later.
- OpenCode agent files with V2 Markdown frontmatter.
- A trusted VS Code workspace because the extension reads and writes agent configuration files.

Example:

```yaml
---
description: Reviews changes without editing files
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Review the current changes and report correctness regressions.
```

Rules are ordered. OpenCode applies the last matching rule, so add broad rules before specific exceptions.

## Usage

1. Open the **OpenCode Agents** activity bar.
2. Expand **Project Agents** or **Global Agents**.
3. Expand an agent to inspect its permission actions.
4. Click a permission to change its wildcard effect.
5. Use an agent's context menu to apply a preset.
6. Expand an action and use its context menu to add a custom resource rule.

Applying a preset requires confirmation. It replaces core wildcard rules and retains custom resource rules
and plugin-specific actions.

## File safety

The extension uses the current VS Code document text before writing. Unsaved editor changes are retained.

Malformed or unreadable agent files appear as warning entries without breaking the other agents in the tree.
Open the file and fix its frontmatter before editing its permissions.

## Privacy and network access

This extension does not collect telemetry and does not send agent files to a server.

## Troubleshooting

- Confirm project agents exist under `.opencode/agents/**/*.md`.
- Confirm global agents exist under `~/.config/opencode/agents/**/*.md`.
- Ensure frontmatter uses V2 `permissions` rules with `action`, `resource`, and `effect`.
- Check the warning entry in the agent tree for a malformed or unreadable file.

## Open source

Contributions, issue reports, and security reports are welcome.
See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

This project is licensed under the [MIT License](LICENSE).

## Türkçe

Eklenti, OpenCode ajanlarının proje ve global izin kurallarını VS Code içinden yönetir.
Arayüz, VS Code diline göre İngilizce veya Türkçe gösterilir.
