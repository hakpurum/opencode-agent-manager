import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import matter from 'gray-matter';
import * as vscode from 'vscode';
import {
    addCustomResourceRule,
    applyPreset,
    EffectState,
    PERMISSION_PRESETS,
    permissionActions,
    PermissionEffect,
    PermissionModelError,
    permissionRules,
    removeResourceRule,
    setResourceEffect,
    setWildcardEffect,
    V2PermissionRule
} from './permissionModel';

type AgentScope = 'project' | 'global';

export function activate(context: vscode.ExtensionContext) {
    const provider = new OpenCodeAgentsProvider();
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('opencodeAgentsView', provider),
        createAgentWatcher(provider),
        createGlobalAgentWatcher(provider),
        vscode.commands.registerCommand('opencodeAgents.refresh', () => provider.refresh()),
        vscode.commands.registerCommand('opencodeAgents.openFile', (item: AgentTreeItem) => {
            if (item?.fileUri) {
                void vscode.window.showTextDocument(item.fileUri);
            }
        }),
        vscode.commands.registerCommand('opencodeAgents.cyclePermission', async (item: PermissionTreeItem) => {
            await runCommand(() => provider.cyclePermission(item));
        }),
        vscode.commands.registerCommand('opencodeAgents.applyPermissionPreset', async (item: AgentTreeItem) => {
            await runCommand(() => provider.applyPermissionPreset(item));
        }),
        vscode.commands.registerCommand('opencodeAgents.addCustomResourceRule', async (item: PermissionTreeItem) => {
            await runCommand(() => provider.addCustomResourceRule(item));
        }),
        vscode.commands.registerCommand('opencodeAgents.cycleCustomResourceRule', async (item: CustomResourceTreeItem) => {
            await runCommand(() => provider.cycleCustomResourceRule(item));
        }),
        vscode.commands.registerCommand('opencodeAgents.deleteCustomResourceRule', async (item: CustomResourceTreeItem) => {
            await runCommand(() => provider.deleteCustomResourceRule(item));
        })
    );
}

async function runCommand(action: () => Promise<void>): Promise<void> {
    try {
        await action();
    } catch (error) {
        const message = localizeError(error);
        void vscode.window.showErrorMessage(
            vscode.l10n.t('Permissions could not be updated: {0}', message)
        );
    }
}

function localizeError(error: unknown): string {
    if (!(error instanceof PermissionModelError)) {
        return error instanceof Error ? error.message : String(error);
    }

    switch (error.code) {
        case 'empty-resource':
            return vscode.l10n.t('The resource rule cannot be empty.');
        case 'wildcard-resource':
            return vscode.l10n.t('A custom resource rule cannot be "*".');
        case 'duplicate-resource':
            return vscode.l10n.t('A rule already exists for resource "{0}".', error.resource ?? '');
        case 'resource-not-found':
            return vscode.l10n.t('Resource rule "{0}" was not found.', error.resource ?? '');
        case 'cannot-delete-wildcard':
            return vscode.l10n.t('The wildcard resource rule cannot be deleted with this action.');
    }
}

function createAgentWatcher(provider: OpenCodeAgentsProvider): vscode.FileSystemWatcher {
    const watcher = vscode.workspace.createFileSystemWatcher('**/.opencode/agents/**/*.md');
    watcher.onDidChange(() => provider.refresh());
    watcher.onDidCreate(() => provider.refresh());
    watcher.onDidDelete(() => provider.refresh());
    return watcher;
}

function createGlobalAgentWatcher(provider: OpenCodeAgentsProvider): vscode.FileSystemWatcher {
    const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(globalAgentsPath(), '**/*.md')
    );
    watcher.onDidChange(() => provider.refresh());
    watcher.onDidCreate(() => provider.refresh());
    watcher.onDidDelete(() => provider.refresh());
    return watcher;
}

function globalAgentsPath(): string {
    return path.join(os.homedir(), '.config', 'opencode', 'agents');
}

class OpenCodeAgentsProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<vscode.TreeItem | undefined | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
        if (!element) {
            const projectFiles = await this.findProjectAgentFiles();
            const globalFiles = findMarkdownFiles(globalAgentsPath());
            return [
                new AgentGroupTreeItem('project', vscode.l10n.t('Project Agents'), projectFiles.length),
                new AgentGroupTreeItem('global', vscode.l10n.t('Global Agents'), globalFiles.length)
            ];
        }

        if (element instanceof AgentGroupTreeItem) {
            const files = element.scope === 'project'
                ? await this.findProjectAgentFiles()
                : findMarkdownFiles(globalAgentsPath());
            return Promise.all(files.map(uri => this.createAgentTreeItem(uri, element.scope)));
        }

        if (element instanceof AgentTreeItem) {
            return permissionActions(element.rules).map(action => {
                const matchingRules = element.rules.filter(rule => rule.action === action.key);
                const customRules = matchingRules.filter(rule => rule.resource !== '*');
                const wildcardRule = matchingRules.find(rule => rule.resource === '*');
                const state: EffectState = wildcardRule?.effect ?? 'default';

                return new PermissionTreeItem(
                    action.key,
                    action.desc,
                    state,
                    element.fileUri,
                    customRules
                );
            });
        }

        if (element instanceof PermissionTreeItem) {
            return element.customRules.map(rule =>
                new CustomResourceTreeItem(rule.action, rule.resource, rule.effect, element.fileUri)
            );
        }

        return [];
    }

    private async findProjectAgentFiles(): Promise<vscode.Uri[]> {
        const files = (await Promise.all(
            (vscode.workspace.workspaceFolders ?? []).map(folder =>
                vscode.workspace.findFiles(new vscode.RelativePattern(folder, '.opencode/agents/**/*.md'))
            )
        )).flat();
        return files.sort((left, right) => left.fsPath.localeCompare(right.fsPath));
    }

    private async createAgentTreeItem(
        uri: vscode.Uri,
        scope: AgentScope
    ): Promise<AgentTreeItem | AgentErrorTreeItem> {
        try {
            const raw = await vscode.workspace.fs.readFile(uri);
            const parsed = matter(Buffer.from(raw).toString('utf8'));
            const name = typeof parsed.data.name === 'string'
                ? parsed.data.name
                : path.basename(uri.fsPath, '.md');
            const mode = typeof parsed.data.mode === 'string' ? parsed.data.mode : 'default';
            return new AgentTreeItem(name, mode, scope, uri, permissionRules(parsed.data.permissions));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Could not read agent file ${uri.fsPath}: ${message}`);
            return new AgentErrorTreeItem(uri, message);
        }
    }

    async cyclePermission(item: PermissionTreeItem): Promise<void> {
        if (!item) {
            return;
        }
        const order: EffectState[] = ['allow', 'ask', 'deny', 'default'];
        const nextState = order[(order.indexOf(item.state) + 1) % order.length];
        await this.updateRules(item.fileUri, rules =>
            setWildcardEffect(rules, item.actionKey, nextState)
        );
    }

    async applyPermissionPreset(item: AgentTreeItem): Promise<void> {
        if (!item) {
            return;
        }
        const selection = await vscode.window.showQuickPick(
            PERMISSION_PRESETS.map(preset => ({
                label: vscode.l10n.t(preset.label),
                detail: vscode.l10n.t(preset.detail),
                preset
            })),
            {
                placeHolder: vscode.l10n.t('Select a permission preset for {0}', item.agentName),
                title: vscode.l10n.t('Apply Permission Preset')
            }
        );
        if (!selection) {
            return;
        }

        const confirmation = await vscode.window.showWarningMessage(
            vscode.l10n.t(
                'Applying "{0}" replaces existing core rules. Custom resource rules are retained.',
                vscode.l10n.t(selection.preset.label)
            ),
            { modal: true },
            vscode.l10n.t('Apply preset')
        );
        if (confirmation === undefined) {
            return;
        }

        await this.updateRules(item.fileUri, rules => applyPreset(selection.preset, rules));
    }

    async addCustomResourceRule(item: PermissionTreeItem): Promise<void> {
        if (!item) {
            return;
        }
        const resource = await vscode.window.showInputBox({
            title: vscode.l10n.t('Add Custom Resource Rule (+)'),
            prompt: vscode.l10n.t('Enter a resource rule for {0}', item.actionKey),
            placeHolder: vscode.l10n.t('git status * or src/**'),
            validateInput: value => {
                const trimmed = value.trim();
                if (!trimmed) {
                    return vscode.l10n.t('The resource rule cannot be empty.');
                }
                if (trimmed === '*') {
                    return vscode.l10n.t('A custom resource rule cannot be "*".');
                }
                if (item.customRules.some(rule => rule.resource === trimmed)) {
                    return vscode.l10n.t('A rule already exists for this resource.');
                }
                return undefined;
            }
        });
        if (resource === undefined) {
            return;
        }

        await this.updateRules(item.fileUri, rules =>
            addCustomResourceRule(rules, item.actionKey, resource)
        );
    }

    async cycleCustomResourceRule(item: CustomResourceTreeItem): Promise<void> {
        if (!item) {
            return;
        }
        const effects: PermissionEffect[] = ['allow', 'ask', 'deny'];
        const nextEffect = effects[(effects.indexOf(item.effect) + 1) % effects.length];
        await this.updateRules(item.fileUri, rules =>
            setResourceEffect(rules, item.actionKey, item.resource, nextEffect)
        );
    }

    async deleteCustomResourceRule(item: CustomResourceTreeItem): Promise<void> {
        if (!item) {
            return;
        }
        await this.updateRules(item.fileUri, rules =>
            removeResourceRule(rules, item.actionKey, item.resource)
        );
    }

    private async updateRules(
        fileUri: vscode.Uri,
        update: (rules: V2PermissionRule[]) => V2PermissionRule[]
    ): Promise<void> {
        const raw = await this.readAgentText(fileUri);
        const parsed = matter(raw);
        const rules = update(permissionRules(parsed.data.permissions));
        if (rules.length === 0) {
            delete parsed.data.permissions;
        } else {
            parsed.data.permissions = rules;
        }
        await this.writeAgentText(fileUri, matter.stringify(parsed.content, parsed.data));
        this.refresh();
    }

    private async readAgentText(fileUri: vscode.Uri): Promise<string> {
        const document = await vscode.workspace.openTextDocument(fileUri);
        return document.getText();
    }

    private async writeAgentText(fileUri: vscode.Uri, content: string): Promise<void> {
        const document = await vscode.workspace.openTextDocument(fileUri);
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
            fileUri,
            new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)),
            content
        );

        if (!await vscode.workspace.applyEdit(edit)) {
            throw new Error(vscode.l10n.t('The agent file could not be updated.'));
        }
        if (!await document.save()) {
            throw new Error(vscode.l10n.t('The agent file could not be saved.'));
        }
    }
}

function findMarkdownFiles(directory: string): vscode.Uri[] {
    if (!fs.existsSync(directory)) {
        return [];
    }

    const files: string[] = [];
    const visit = (current: string): void => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const entryPath = path.join(current, entry.name);
            if (entry.isDirectory()) {
                visit(entryPath);
            } else if (entry.isFile() && entry.name.endsWith('.md')) {
                files.push(entryPath);
            }
        }
    };
    visit(directory);
    return files.sort((left, right) => left.localeCompare(right)).map(file => vscode.Uri.file(file));
}

class AgentGroupTreeItem extends vscode.TreeItem {
    constructor(
        public readonly scope: AgentScope,
        label: string,
        count: number
    ) {
        super(label, vscode.TreeItemCollapsibleState.Expanded);
        this.description = `(${count})`;
        this.tooltip = scope === 'project'
            ? vscode.l10n.t('.opencode/agents files in the workspace')
            : globalAgentsPath();
        this.contextValue = 'agentGroup';
        this.iconPath = new vscode.ThemeIcon(scope === 'project' ? 'folder-library' : 'globe');
    }
}

class AgentTreeItem extends vscode.TreeItem {
    constructor(
        public readonly agentName: string,
        public readonly mode: string,
        public readonly scope: AgentScope,
        public readonly fileUri: vscode.Uri,
        public readonly rules: V2PermissionRule[]
    ) {
        super(agentName, vscode.TreeItemCollapsibleState.Collapsed);
        this.description = `(${mode})`;
        this.tooltip = fileUri.fsPath;
        this.contextValue = 'agent';
        this.iconPath = new vscode.ThemeIcon(scope === 'project' ? 'hubot' : 'globe');
    }
}

class AgentErrorTreeItem extends vscode.TreeItem {
    constructor(
        public readonly fileUri: vscode.Uri,
        message: string
    ) {
        super(path.basename(fileUri.fsPath), vscode.TreeItemCollapsibleState.None);
        this.description = vscode.l10n.t('Cannot read agent file');
        this.tooltip = vscode.l10n.t(
            'Could not read "{0}": {1}',
            fileUri.fsPath,
            message
        );
        this.contextValue = 'agentError';
        this.iconPath = new vscode.ThemeIcon('warning');
        this.command = {
            command: 'opencodeAgents.openFile',
            title: vscode.l10n.t('Open Agent Markdown File'),
            arguments: [this]
        };
    }
}

class PermissionTreeItem extends vscode.TreeItem {
    constructor(
        public readonly actionKey: string,
        public readonly actionDesc: string,
        public readonly state: EffectState,
        public readonly fileUri: vscode.Uri,
        public readonly customRules: V2PermissionRule[]
    ) {
        super(
            actionKey,
            customRules.length > 0
                ? vscode.TreeItemCollapsibleState.Collapsed
                : vscode.TreeItemCollapsibleState.None
        );

        const extra = customRules.length > 0
            ? ` • ${vscode.l10n.t('{0} custom resources', customRules.length)}`
            : '';
        this.description = `${state}${extra} • ${vscode.l10n.t(actionDesc)}`;
        this.tooltip = vscode.l10n.t('Click: allow → ask → deny → default (resource: "*")');
        this.contextValue = 'permission';
        this.iconPath = stateIcon(state);
        this.command = {
            command: 'opencodeAgents.cyclePermission',
            title: vscode.l10n.t('Toggle Permission'),
            arguments: [this]
        };
    }
}

class CustomResourceTreeItem extends vscode.TreeItem {
    constructor(
        public readonly actionKey: string,
        public readonly resource: string,
        public readonly effect: PermissionEffect,
        public readonly fileUri: vscode.Uri
    ) {
        super(resource, vscode.TreeItemCollapsibleState.None);
        this.description = effect;
        this.tooltip = vscode.l10n.t('{0}: {1} • Click: allow → ask → deny', actionKey, resource);
        this.contextValue = 'customResourceRule';
        this.iconPath = stateIcon(effect);
        this.command = {
            command: 'opencodeAgents.cycleCustomResourceRule',
            title: vscode.l10n.t('Toggle Custom Resource Rule'),
            arguments: [this]
        };
    }
}

function stateIcon(state: EffectState): vscode.ThemeIcon {
    switch (state) {
        case 'allow':
            return new vscode.ThemeIcon('pass', new vscode.ThemeColor('testing.iconPassed'));
        case 'ask':
            return new vscode.ThemeIcon('question', new vscode.ThemeColor('list.warningForeground'));
        case 'deny':
            return new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
        default:
            return new vscode.ThemeIcon('circle-outline');
    }
}

export function deactivate() {}
