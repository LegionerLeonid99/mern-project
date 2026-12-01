// Older published records have no inLibrary field. Only explicit false is task-local.
const libraryRecordsOnly = { inLibrary: { $ne: false } };

module.exports = { libraryRecordsOnly };
