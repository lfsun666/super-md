// IPC channel constants — single source of truth

// File system channels (request-response)
export const FS_READ_FILE = 'fs:readFile';
export const FS_WRITE_FILE = 'fs:writeFile';
export const FS_READ_DIR_TREE = 'fs:readDirTree';
export const FS_OPEN_FOLDER = 'fs:openFolder';
export const FS_CREATE_FILE = 'fs:createFile';
export const FS_CREATE_DIR = 'fs:createDir';
export const FS_RENAME = 'fs:rename';
export const FS_DELETE = 'fs:delete';
export const FS_WRITE_FILE_BASE64 = 'fs:writeFileBase64';
export const FS_READ_FILE_BASE64 = 'fs:readFileBase64';
export const FS_COPY_FILE = 'fs:copyFile';
export const FS_WATCH_START = 'fs:watchStart';
export const FS_WATCH_STOP = 'fs:watchStop';

// File system channels (event: main → renderer)
export const FS_CHANGED = 'fs:changed';

// Git channels (request-response)
export const GIT_STATUS = 'git:status';
export const GIT_DIFF = 'git:diff';
export const GIT_STAGE = 'git:stage';
export const GIT_UNSTAGE = 'git:unstage';
export const GIT_STAGE_ALL = 'git:stageAll';
export const GIT_UNSTAGE_ALL = 'git:unstageAll';
export const GIT_COMMIT = 'git:commit';
export const GIT_LOG = 'git:log';
export const GIT_BRANCHES = 'git:branches';
export const GIT_CHECKOUT = 'git:checkout';
export const GIT_CHECKOUT_RESOLVE = 'git:checkoutResolve';
export const GIT_CREATE_BRANCH = 'git:createBranch';
export const GIT_DELETE_BRANCH = 'git:deleteBranch';
export const GIT_PUSH = 'git:push';
export const GIT_PULL = 'git:pull';
export const GIT_FETCH = 'git:fetch';
export const GIT_MERGE = 'git:merge';
export const GIT_PUSH_BRANCH = 'git:pushBranch';
export const GIT_PULL_BRANCH = 'git:pullBranch';
export const GIT_MERGE_INTO = 'git:mergeInto';
export const GIT_CONFLICT_STATE = 'git:conflictState';
export const GIT_CONFLICT_VERSIONS = 'git:conflictVersions';
export const GIT_CONFLICT_RESOLVE = 'git:conflictResolve';
export const GIT_CONFLICT_SAVE = 'git:conflictSave';
export const GIT_MERGE_COMPLETE = 'git:mergeComplete';
export const GIT_MERGE_ABORT = 'git:mergeAbort';
export const GIT_CURRENT_BRANCH = 'git:currentBranch';
export const GIT_AHEAD_BEHIND = 'git:aheadBehind';
export const GIT_IS_REPO = 'git:isRepo';
export const GIT_CLONE = 'git:clone';
export const GIT_DISCARD = 'git:discard';
export const GIT_STASH_LIST = 'git:stashList';
export const GIT_STASH_PUSH = 'git:stashPush';
export const GIT_STASH_APPLY = 'git:stashApply';
export const GIT_STASH_POP = 'git:stashPop';
export const GIT_STASH_DROP = 'git:stashDrop';
export const GIT_STASH_FILES = 'git:stashFiles';
export const GIT_STASH_FILE_DIFF = 'git:stashFileDiff';
export const GIT_STASH_RENAME = 'git:stashRename';
export const GIT_EXPORT_PATCH = 'git:exportPatch';
export const GIT_APPLY_PATCH = 'git:applyPatch';
export const GIT_COMMIT_DETAIL = 'git:commitDetail';
export const GIT_COMMIT_FILE_DIFF = 'git:commitFileDiff';
export const GIT_FILE_HISTORY = 'git:fileHistory';

// Git channels (event: main → renderer)
export const GIT_PROGRESS = 'git:progress';
export const GIT_OPERATION_COMPLETE = 'git:operationComplete';

// Settings channels (request-response)
export const SETTINGS_GET = 'settings:get';
export const SETTINGS_SET = 'settings:set';
export const SETTINGS_STORAGE_INFO = 'settings:storageInfo';
export const SETTINGS_SET_DATA_DIR = 'settings:setDataDir';

// Export channels
export const EXPORT_PDF = 'export:pdf';

// Search channels
export const SEARCH_IN_FILES = 'search:inFiles';

// Image management channels
export const IMAGES_SCAN = 'images:scan';

// Shell channels
export const SHELL_SHOW_ITEM = 'shell:showItem';
export const SHELL_OPEN_EXTERNAL = 'shell:openExternal';

// Dialog channels
export const DIALOG_OPEN_FOLDER = 'dialog:openFolder';
export const DIALOG_OPEN_FILE = 'dialog:openFile';
export const DIALOG_SAVE_FILE = 'dialog:saveFile';
export const DIALOG_CONFIRM = 'dialog:confirm';
