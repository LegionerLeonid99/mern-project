const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const localConfig = resolve(__dirname, '../../.prettierrc');
const base = existsSync(localConfig) ? JSON.parse(readFileSync(localConfig, 'utf8')) : {};

module.exports = {
  ...base,
  overrides: [
    ...(base.overrides ?? []),
    {
      files: [
        'pages/{KanbanPage,KanbanDemo}.jsx',
        'api/tasks.js',
        'utils/{kanban,kanban.test,deadline,taskFilters,useKanbanDialog,useKanbanLoad,useKanbanSave,useKanbanShortcuts}.js',
      ],
      options: require('./components/kanban/.prettierrc.json'),
    },
  ],
};
