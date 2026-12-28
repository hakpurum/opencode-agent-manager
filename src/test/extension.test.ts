import * as assert from 'assert';
import * as vscode from 'vscode';

suite('Extension Test Suite', () => {
    test('extension activates and registers its commands', async () => {
        const extension = vscode.extensions.all.find(candidate =>
            candidate.packageJSON.name === 'opencode-agent-manager'
        );
        assert.ok(extension);
        await extension.activate();
        assert.ok(extension.isActive);

        const commands = await vscode.commands.getCommands(true);
        assert.ok(commands.includes('opencodeAgents.refresh'));
        assert.ok(commands.includes('opencodeAgents.applyPermissionPreset'));
        assert.ok(commands.includes('opencodeAgents.addCustomResourceRule'));
    });
});
