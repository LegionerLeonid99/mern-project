// Defines how queries distinguish the current task briefing from published Library records.
// Include older published records that predate the inLibrary field.
const libraryRecordsOnly = { inLibrary: { $ne: false } };

module.exports = { libraryRecordsOnly };
