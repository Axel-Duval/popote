// The version of the backup format follows the major version of the app (package.json): a new major version of the app is
// the moment to change what a backup contains. A test checks both stay aligned. No dependency here: the web app shows it.
export const BACKUP_FORMAT = "popote/v1"
