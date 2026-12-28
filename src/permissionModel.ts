export type PermissionEffect = 'allow' | 'ask' | 'deny';
export type EffectState = PermissionEffect | 'default';

export interface V2PermissionRule {
    action: string;
    resource: string;
    effect: PermissionEffect;
}

export interface PermissionAction {
    key: string;
    desc: string;
}

export interface PermissionPreset {
    id: 'reviewer' | 'safe-developer' | 'full-access';
    label: string;
    detail: string;
    effects: Record<string, PermissionEffect>;
}

export const ALL_V2_ACTIONS: PermissionAction[] = [
    { key: 'read', desc: 'Read files' },
    { key: 'edit', desc: 'Edit or write files' },
    { key: 'shell', desc: 'Run terminal commands' },
    { key: 'subagent', desc: 'Call subagents' },
    { key: 'glob', desc: 'Search file patterns' },
    { key: 'grep', desc: 'Search file contents' },
    { key: 'skill', desc: 'Load skills' },
    { key: 'question', desc: 'Ask the user questions' },
    { key: 'webfetch', desc: 'Fetch URL content' },
    { key: 'websearch', desc: 'Search the web' },
    { key: 'generate_image', desc: 'Generate images' },
    { key: 'external_directory', desc: 'Access external directories' },
    { key: 'opencode_list_mcp_resources', desc: 'List MCP resources' },
    { key: 'opencode_read_mcp_resource', desc: 'Read MCP resources' },
    { key: 'execute', desc: 'Execute Code Mode tools' }
];

const CORE_ACTION_KEYS = new Set(ALL_V2_ACTIONS.map(action => action.key));
const ALL_ALLOW_EFFECTS = Object.fromEntries(
    ALL_V2_ACTIONS.map(action => [action.key, 'allow' as const])
);

export const PERMISSION_PRESETS: PermissionPreset[] = [
    {
        id: 'reviewer',
        label: 'Read-only (Reviewer)',
        detail: 'Reading and analysis are allowed; editing, terminal, and external access are denied.',
        effects: {
            read: 'allow',
            edit: 'deny',
            shell: 'deny',
            subagent: 'deny',
            glob: 'allow',
            grep: 'allow',
            skill: 'allow',
            question: 'allow',
            webfetch: 'allow',
            websearch: 'allow',
            generate_image: 'deny',
            external_directory: 'deny',
            opencode_list_mcp_resources: 'allow',
            opencode_read_mcp_resource: 'deny',
            execute: 'deny'
        }
    },
    {
        id: 'safe-developer',
        label: 'Safe Developer',
        detail: 'Editing is allowed; terminal, agent, and external access require approval.',
        effects: {
            read: 'allow',
            edit: 'allow',
            shell: 'ask',
            subagent: 'ask',
            glob: 'allow',
            grep: 'allow',
            skill: 'allow',
            question: 'allow',
            webfetch: 'ask',
            websearch: 'ask',
            generate_image: 'ask',
            external_directory: 'ask',
            opencode_list_mcp_resources: 'allow',
            opencode_read_mcp_resource: 'ask',
            execute: 'ask'
        }
    },
    {
        id: 'full-access',
        label: 'Full Access',
        detail: 'All permission actions are set to allow.',
        effects: ALL_ALLOW_EFFECTS
    }
];

export function permissionActions(rules: V2PermissionRule[]): PermissionAction[] {
    const actions = ALL_V2_ACTIONS.map(action => ({ ...action }));
    const known = new Set(CORE_ACTION_KEYS);

    for (const rule of rules) {
        if (!known.has(rule.action)) {
            actions.push({ key: rule.action, desc: rule.action });
            known.add(rule.action);
        }
    }

    return actions;
}

export function permissionRules(value: unknown): V2PermissionRule[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.filter(isPermissionRule).map(rule => ({ ...rule }));
}

function isPermissionRule(value: unknown): value is V2PermissionRule {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const rule = value as Partial<V2PermissionRule>;
    return typeof rule.action === 'string'
        && typeof rule.resource === 'string'
        && (rule.effect === 'allow' || rule.effect === 'ask' || rule.effect === 'deny');
}

export function setWildcardEffect(
    rules: V2PermissionRule[],
    action: string,
    effect: EffectState
): V2PermissionRule[] {
    const updated = rules
        .filter(rule => rule.action !== action || rule.resource !== '*')
        .map(rule => ({ ...rule }));

    if (effect === 'default') {
        return updated;
    }

    updated.unshift({ action, resource: '*', effect });
    return updated;
}

export function addCustomResourceRule(
    rules: V2PermissionRule[],
    action: string,
    resource: string,
    effect: PermissionEffect = 'ask'
): V2PermissionRule[] {
    const normalizedResource = resource.trim();
    if (!normalizedResource) {
        throw new PermissionModelError('empty-resource');
    }
    if (normalizedResource === '*') {
        throw new PermissionModelError('wildcard-resource');
    }
    if (rules.some(rule => rule.action === action && rule.resource === normalizedResource)) {
        throw new PermissionModelError('duplicate-resource', normalizedResource);
    }

    return [...rules.map(rule => ({ ...rule })), {
        action,
        resource: normalizedResource,
        effect
    }];
}

export function setResourceEffect(
    rules: V2PermissionRule[],
    action: string,
    resource: string,
    effect: PermissionEffect
): V2PermissionRule[] {
    let found = false;
    const updated = rules.map(rule => {
        if (rule.action === action && rule.resource === resource) {
            found = true;
            return { ...rule, effect };
        }
        return { ...rule };
    });

    if (!found) {
        throw new PermissionModelError('resource-not-found', resource);
    }
    return updated;
}

export function removeResourceRule(
    rules: V2PermissionRule[],
    action: string,
    resource: string
): V2PermissionRule[] {
    if (resource === '*') {
        throw new PermissionModelError('cannot-delete-wildcard');
    }
    return rules
        .filter(rule => rule.action !== action || rule.resource !== resource)
        .map(rule => ({ ...rule }));
}

export function applyPreset(
    preset: PermissionPreset,
    existingRules: V2PermissionRule[] = []
): V2PermissionRule[] {
    const wildcardRules = ALL_V2_ACTIONS.map(action => ({
        action: action.key,
        resource: '*',
        effect: preset.effects[action.key]
    }));
    const preservedRules = existingRules
        .filter(rule => rule.resource !== '*' || !CORE_ACTION_KEYS.has(rule.action))
        .map(rule => ({ ...rule }));

    return [...wildcardRules, ...preservedRules];
}

export type PermissionModelErrorCode =
    | 'empty-resource'
    | 'wildcard-resource'
    | 'duplicate-resource'
    | 'resource-not-found'
    | 'cannot-delete-wildcard';

export class PermissionModelError extends Error {
    constructor(
        public readonly code: PermissionModelErrorCode,
        public readonly resource?: string
    ) {
        super(code);
        this.name = 'PermissionModelError';
    }
}
