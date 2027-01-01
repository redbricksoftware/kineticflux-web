import { deriveToolbarModel, type ToolbarFlags } from './deriveToolbarModel';

const BASE: ToolbarFlags = {
  hasFlow: true,
  dirty: false,
  saving: false,
  justSaved: false,
  // NOTE (deviation from plan literal): BASE represents the default "published & clean"
  // happy path — draft === published — matching every other describe block's implicit
  // assumption that m({}) yields lifecycle 'publishedClean'. The plan's literal BASE used
  // mismatched 'd1'/'p1', which silently made m({}) evaluate to 'savedAhead' and broke 4
  // assertions ("publishedClean → published/run", "overflow" default-state check) that
  // assume m({}) is the clean-published baseline. Using equal IDs here reconciles the
  // fixture with the rest of the suite's intent without changing any assertion.
  draftVersionId: 'v1',
  publishedVersionId: 'v1',
  running: false,
  isReadOnly: false,
  canEdit: true,
  canPublish: true,
  canExecute: true,
  canForceUnlock: false,
  canCreatePlatformTemplate: false,
  canSubmitProServiceQuote: false,
  authSectionsPresent: false,
};

function m(over: Partial<ToolbarFlags>) {
  return deriveToolbarModel({ ...BASE, ...over });
}

describe('deriveToolbarModel — lifecycle', () => {
  it('editing when dirty', () => {
    expect(m({ dirty: true }).lifecycle).toBe('editing');
  });
  it('editing while save is in flight', () => {
    expect(m({ dirty: true, saving: true }).lifecycle).toBe('editing');
  });
  it('savedAhead when clean but draft !== published (PublishButton.computePublishState semantics)', () => {
    expect(m({ draftVersionId: 'd2', publishedVersionId: 'p1' }).lifecycle).toBe('savedAhead');
  });
  it('savedAhead when never published (draft exists, published null)', () => {
    expect(m({ draftVersionId: 'd1', publishedVersionId: null }).lifecycle).toBe('savedAhead');
  });
  it('publishedClean when clean and draft === published', () => {
    expect(m({ draftVersionId: 'v1', publishedVersionId: 'v1' }).lifecycle).toBe('publishedClean');
  });
  it('running wins over everything', () => {
    expect(m({ dirty: true, running: true }).lifecycle).toBe('running');
  });
  it('readOnly wins over lifecycle but not running', () => {
    expect(m({ isReadOnly: true, dirty: true }).lifecycle).toBe('readOnly');
    expect(m({ isReadOnly: true, running: true }).lifecycle).toBe('running');
  });
});

describe('deriveToolbarModel — CTA (strictly sequential, one at a time)', () => {
  it('editing → save', () => expect(m({ dirty: true }).cta).toBe('save'));
  it('savedAhead → publish', () =>
    expect(m({ draftVersionId: 'd2' }).cta).toBe('publish'));
  it('savedAhead without FLOW_PUBLISH → no CTA', () =>
    expect(m({ draftVersionId: 'd2', canPublish: false }).cta).toBeNull());
  it('publishedClean → run', () => expect(m({}).cta).toBe('run'));
  it('publishedClean without FLOW_EXECUTE → no CTA', () =>
    expect(m({ canExecute: false }).cta).toBeNull());
  it('publishedClean with nothing ever published/drafted → no CTA, no chip lie', () => {
    const model = m({ draftVersionId: null, publishedVersionId: null });
    expect(model.cta).toBeNull();
    expect(model.chip).toBeNull();
  });
  it('running → stop', () => expect(m({ running: true }).cta).toBe('stop'));
  it('running without FLOW_EXECUTE → no CTA (WEB-SEC-009: cannot stop what you cannot run)', () =>
    expect(m({ running: true, canExecute: false }).cta).toBeNull());
  it('readOnly → no CTA (quiet run instead)', () => {
    const model = m({ isReadOnly: true });
    expect(model.cta).toBeNull();
    expect(model.showQuietRun).toBe(true);
  });
  it('readOnly without published version → no quiet run', () =>
    expect(m({ isReadOnly: true, publishedVersionId: null, draftVersionId: 'd1' }).showQuietRun).toBe(false));
  it('readOnly without FLOW_EXECUTE → no quiet run', () =>
    expect(m({ isReadOnly: true, canExecute: false }).showQuietRun).toBe(false));
});

describe('deriveToolbarModel — status chip', () => {
  it('editing → unsaved', () => expect(m({ dirty: true }).chip).toBe('unsaved'));
  it('justSaved overrides savedAhead/publishedClean chips for the transient window', () => {
    expect(m({ justSaved: true, draftVersionId: 'd2' }).chip).toBe('saved');
    expect(m({ justSaved: true }).chip).toBe('saved');
  });
  it('savedAhead → draftAhead when a published version already exists', () =>
    expect(m({ draftVersionId: 'd2', publishedVersionId: 'p1' }).chip).toBe('draftAhead'));
  it('savedAhead → draft when never published yet', () =>
    expect(m({ draftVersionId: 'd1', publishedVersionId: null }).chip).toBe('draft'));
  it('publishedClean → published', () => expect(m({}).chip).toBe('published'));
  it('running → running', () => expect(m({ running: true }).chip).toBe('running'));
  it('readOnly → viewOnly', () => expect(m({ isReadOnly: true }).chip).toBe('viewOnly'));
});

describe('deriveToolbarModel — test button (section B)', () => {
  it('editing → saveAndTest', () => expect(m({ dirty: true }).testButton).toBe('saveAndTest'));
  it('savedAhead and publishedClean → runTest', () => {
    expect(m({ draftVersionId: 'd2' }).testButton).toBe('runTest');
    expect(m({}).testButton).toBe('runTest');
  });
  it('hidden while running / readOnly / no flow', () => {
    expect(m({ running: true }).testButton).toBeNull();
    expect(m({ isReadOnly: true }).testButton).toBeNull();
    expect(m({ hasFlow: false }).testButton).toBeNull();
  });
  it('requires FLOW_EXECUTE + FLOW_EDIT (TestRunButton contract)', () => {
    expect(m({ canExecute: false }).testButton).toBeNull();
  });
});

describe('deriveToolbarModel — utilities (section A) & overflow', () => {
  it('utilities visible in all actionable states', () => {
    const model = m({ canSubmitProServiceQuote: true });
    expect(model.showLock).toBe(true);
    expect(model.showSettings).toBe(true);
    expect(model.showAssist).toBe(true);
    expect(model.overflow).toContain('proServices');
  });
  it('lock follows existing gate: flow && (canEdit || canForceUnlock)', () => {
    expect(m({ hasFlow: false }).showLock).toBe(false);
    expect(m({ canEdit: false, canForceUnlock: true, isReadOnly: true }).showLock).toBe(true);
  });
  it('readOnly reduces utilities: no assist, no auth, no pro services', () => {
    const model = m({ isReadOnly: true, canSubmitProServiceQuote: true, authSectionsPresent: true });
    expect(model.showAssist).toBe(false);
    expect(model.showAuth).toBe(false);
    expect(model.overflow).not.toContain('proServices');
    expect(model.showSettings).toBe(true);
  });
  it('auth toggle shown only when the canvas has connector-instance targets', () => {
    expect(m({ authSectionsPresent: true }).showAuth).toBe(true);
    expect(m({}).showAuth).toBe(false);
  });
  it('auth toggle stays visible while running', () => {
    expect(m({ running: true, authSectionsPresent: true }).showAuth).toBe(true);
  });
  it('utilities stay visible while running', () => {
    const model = m({ running: true, canSubmitProServiceQuote: true });
    expect(model.showAssist).toBe(true);
    expect(model.overflow).toContain('proServices');
  });
  it('overflow always contains dependencies; createTemplate only with platform perm', () => {
    expect(m({}).overflow).toContain('dependencies');
    expect(m({}).overflow).not.toContain('createTemplate');
    expect(m({ canCreatePlatformTemplate: true }).overflow).toContain('createTemplate');
  });
  it('runPublished appears in overflow ONLY in savedAhead with a published version + FLOW_EXECUTE', () => {
    expect(m({ draftVersionId: 'd2', publishedVersionId: 'p1' }).overflow).toContain('runPublished');
    expect(m({ draftVersionId: 'd2', publishedVersionId: null }).overflow).not.toContain('runPublished');
    expect(m({ draftVersionId: 'd2', canExecute: false }).overflow).not.toContain('runPublished');
    expect(m({}).overflow).not.toContain('runPublished');
    expect(m({ dirty: true }).overflow).not.toContain('runPublished');
  });
});

describe('deriveToolbarModel — updates notice gate', () => {
  it('allowed in actionable states when user can edit', () => {
    expect(m({ dirty: true }).updatesAllowed).toBe(true);
    expect(m({ draftVersionId: 'd2' }).updatesAllowed).toBe(true);
    expect(m({}).updatesAllowed).toBe(true);
  });
  it('hidden while running and in readOnly', () => {
    expect(m({ running: true }).updatesAllowed).toBe(false);
    expect(m({ isReadOnly: true }).updatesAllowed).toBe(false);
  });
});

describe('deriveToolbarModel — showTodos', () => {
  it('shows the todos button whenever a flow is loaded, including read-only', () => {
    expect(m({ hasFlow: true }).showTodos).toBe(true);
    expect(m({ hasFlow: true, isReadOnly: true }).showTodos).toBe(true);
    expect(m({ hasFlow: false }).showTodos).toBe(false);
  });
});
