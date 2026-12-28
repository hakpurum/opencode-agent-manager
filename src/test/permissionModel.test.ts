import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import {
    addCustomResourceRule,
    ALL_V2_ACTIONS,
    applyPreset,
    PERMISSION_PRESETS,
    permissionActions,
    removeResourceRule,
    setResourceEffect,
    setWildcardEffect,
    V2PermissionRule
} from '../permissionModel';

suite('Permission Model', () => {
    const wildcard: V2PermissionRule = { action: 'shell', resource: '*', effect: 'ask' };

    test('core actions match current OpenCode V2 permission actions', () => {
        const actions = new Set(ALL_V2_ACTIONS.map(action => action.key));
        assert.deepStrictEqual([...actions].sort(), [
            'edit',
            'execute',
            'external_directory',
            'generate_image',
            'glob',
            'grep',
            'opencode_list_mcp_resources',
            'opencode_read_mcp_resource',
            'question',
            'read',
            'shell',
            'skill',
            'subagent',
            'webfetch',
            'websearch'
        ].sort());
    });

    test('wildcard effects preserve custom rules after the wildcard', () => {
        const custom: V2PermissionRule = {
            action: 'shell',
            resource: 'git status *',
            effect: 'allow'
        };
        const updated = setWildcardEffect([custom], 'shell', 'deny');

        assert.deepStrictEqual(updated, [
            { action: 'shell', resource: '*', effect: 'deny' },
            custom
        ]);
    });

    test('default removes only the wildcard rule', () => {
        const custom: V2PermissionRule = {
            action: 'shell',
            resource: 'git status *',
            effect: 'allow'
        };
        assert.deepStrictEqual(setWildcardEffect([custom, wildcard], 'shell', 'default'), [custom]);
    });

    test('custom resource rules can be added, cycled, and deleted', () => {
        const added = addCustomResourceRule([wildcard], 'shell', '  git status *  ');
        const cycled = setResourceEffect(added, 'shell', 'git status *', 'deny');
        const removed = removeResourceRule(cycled, 'shell', 'git status *');

        assert.equal(cycled[1].effect, 'deny');
        assert.deepStrictEqual(removed, [wildcard]);
    });

    test('custom resource rules reject wildcard and duplicate resources', () => {
        assert.throws(() => addCustomResourceRule([], 'shell', '*'));
        assert.throws(() => addCustomResourceRule([
            { action: 'shell', resource: 'src/**', effect: 'ask' }
        ], 'shell', 'src/**'));
    });

    test('each preset produces one wildcard rule per action', () => {
        for (const preset of PERMISSION_PRESETS) {
            const rules = applyPreset(preset);
            assert.equal(rules.length, ALL_V2_ACTIONS.length);
            assert.ok(rules.every(rule => rule.resource === '*'));
            assert.deepStrictEqual(
                rules.map(rule => rule.action),
                ALL_V2_ACTIONS.map(action => action.key)
            );
        }
    });

    test('presets preserve custom and plugin-specific rules', () => {
        const preset = PERMISSION_PRESETS.find(candidate => candidate.id === 'reviewer');
        assert.ok(preset);
        const custom: V2PermissionRule = {
            action: 'shell',
            resource: 'git status *',
            effect: 'allow'
        };
        const plugin: V2PermissionRule = {
            action: 'mcp-atlassian_search',
            resource: '*',
            effect: 'deny'
        };

        const rules = applyPreset(preset, [custom, plugin]);

        assert.ok(rules.includes(custom) || rules.some(rule =>
            rule.action === custom.action
            && rule.resource === custom.resource
            && rule.effect === custom.effect
        ));
        assert.ok(rules.some(rule =>
            rule.action === plugin.action
            && rule.resource === plugin.resource
            && rule.effect === plugin.effect
        ));
    });

    test('permission actions include plugin-specific actions', () => {
        const actions = permissionActions([{
            action: 'mcp-atlassian_search',
            resource: '*',
            effect: 'ask'
        }]);

        assert.ok(actions.some(action => action.key === 'mcp-atlassian_search'));
    });

    test('reviewer preset stays read-only and full access allows everything', () => {
        const reviewer = PERMISSION_PRESETS.find(preset => preset.id === 'reviewer');
        const fullAccess = PERMISSION_PRESETS.find(preset => preset.id === 'full-access');
        assert.ok(reviewer);
        assert.ok(fullAccess);

        const reviewerRules = applyPreset(reviewer);
        const fullAccessRules = applyPreset(fullAccess);
        assert.equal(reviewerRules.find(rule => rule.action === 'read')?.effect, 'allow');
        assert.equal(reviewerRules.find(rule => rule.action === 'edit')?.effect, 'deny');
        assert.equal(reviewerRules.find(rule => rule.action === 'shell')?.effect, 'deny');
        assert.ok(fullAccessRules.every(rule => rule.effect === 'allow'));
    });

    test('manifest localization files use the same English keys', () => {
        const root = extensionRoot();
        const english = readJson(path.join(root, 'package.nls.json'));
        const turkish = readJson(path.join(root, 'package.nls.tr.json'));

        assert.deepStrictEqual(Object.keys(turkish).sort(), Object.keys(english).sort());
    });

    test('runtime localization contains every localized model string', () => {
        const root = extensionRoot();
        const translations = readJson(path.join(root, 'l10n', 'bundle.l10n.tr.json'));
        const sourceStrings = [
            ...ALL_V2_ACTIONS.map(action => action.desc),
            ...PERMISSION_PRESETS.flatMap(preset => [preset.label, preset.detail])
        ];

        for (const value of sourceStrings) {
            assert.ok(value in translations, `Missing Turkish translation for "${value}"`);
        }
    });
});

function readJson(filePath: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
}

function extensionRoot(): string {
    return path.join(__dirname, '..', '..');
}
