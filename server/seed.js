// server/seed.js
// Idempotent database seeder for CM6311 Group 10.
// Populates users, projects, tasks, and deliverables collections in MongoDB.
// Run inside server/: node seed.js

require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Project = require('./models/Project');
const { Task, Deliverable } = require('./kanban/models');

function offsetIsoDate(days) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function minutesAgo(mins) {
  return new Date(Date.now() - mins * 60 * 1000);
}

const SEED_USERS = [
  { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', minsAgo: 5 },
  { name: 'Aiysha Asif', email: 'asifa4@cardiff.ac.uk', minsAgo: 18 },
  { name: 'Gustas Jarusevicius', email: 'jaruseviciusg@cardiff.ac.uk', minsAgo: 42 },
  { name: 'Fontaine Wong', email: 'wongf6@cardiff.ac.uk', minsAgo: 95 },
  { name: 'Laurat Koki', email: 'kokil@cardiff.ac.uk', minsAgo: 150 },
  { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk', minsAgo: 320 },
  { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk', minsAgo: 720 },
  { name: 'Dylan Pritchard', email: 'pritchardd@cardiff.ac.uk', minsAgo: 1440 },
  { name: 'Demo User', email: 'demo@example.com', minsAgo: 2880 },
];

const SEED_PROJECTS = [
  {
    name: 'DanTes',
    description: 'Primary team workspace and integration test board for CM6311 sprints.',
    order: 0,
    minsAgo: 5,
    members: [
      { name: 'Demo User', email: 'demo@example.com', role: 'owner' },
      { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', role: 'member' },
      { name: 'Aiysha Asif', email: 'asifa4@cardiff.ac.uk', role: 'member' },
      { name: 'Gustas Jarusevicius', email: 'jaruseviciusg@cardiff.ac.uk', role: 'member' },
      { name: 'Fontaine Wong', email: 'wongf6@cardiff.ac.uk', role: 'member' },
      { name: 'Laurat Koki', email: 'kokil@cardiff.ac.uk', role: 'member' },
    ],
    invites: ['reviewer@cardiff.ac.uk'],
  },
  {
    name: 'CM6311 Group 10 Tracker',
    description: 'Full-stack MERN Kanban task tracker, accessibility audit, and sprint delivery board.',
    order: 1,
    minsAgo: 20,
    members: [
      { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', role: 'owner' },
      { name: 'Fontaine Wong', email: 'wongf6@cardiff.ac.uk', role: 'member' },
      { name: 'Gustas Jarusevicius', email: 'jaruseviciusg@cardiff.ac.uk', role: 'member' },
      { name: 'Aiysha Asif', email: 'asifa4@cardiff.ac.uk', role: 'member' },
      { name: 'Laurat Koki', email: 'kokil@cardiff.ac.uk', role: 'member' },
    ],
    invites: ['ta-support@cardiff.ac.uk'],
  },
  {
    name: 'Marketing Site Revamp',
    description: 'Responsive landing page refresh, SEO metadata updates, and mobile navigation QA.',
    order: 2,
    minsAgo: 65,
    members: [
      { name: 'Laurat Koki', email: 'kokil@cardiff.ac.uk', role: 'owner' },
      { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk', role: 'member' },
      { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', role: 'member' },
      { name: 'Demo User', email: 'demo@example.com', role: 'member' },
    ],
    invites: ['design-lead@cardiff.ac.uk'],
  },
  {
    name: 'Design Systems Guild',
    description: 'MongoDB LeafyGreen tokens, high-contrast themes, and WCAG 2.2 AA component library.',
    order: 3,
    minsAgo: 180,
    members: [
      { name: 'Fontaine Wong', email: 'wongf6@cardiff.ac.uk', role: 'owner' },
      { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', role: 'member' },
      { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk', role: 'member' },
      { name: 'Aiysha Asif', email: 'asifa4@cardiff.ac.uk', role: 'member' },
    ],
    invites: [],
  },
  {
    name: 'Portfolio Site',
    description: 'Interactive showcase, API documentation portal, and client deployment pipeline.',
    order: 4,
    minsAgo: 1440,
    members: [
      { name: 'Gustas Jarusevicius', email: 'jaruseviciusg@cardiff.ac.uk', role: 'owner' },
      { name: 'Dylan Pritchard', email: 'pritchardd@cardiff.ac.uk', role: 'member' },
      { name: 'Carys Bowen', email: 'bowenc@cardiff.ac.uk', role: 'member' },
      { name: 'Demo User', email: 'demo@example.com', role: 'member' },
    ],
    invites: ['mentor@cardiff.ac.uk'],
  },
  {
    name: 'Mobile App Sprint',
    description: 'Cross-platform push notifications, offline board cache, and gesture navigation.',
    order: 5,
    minsAgo: 4320,
    members: [
      { name: 'Aiysha Asif', email: 'asifa4@cardiff.ac.uk', role: 'owner' },
      { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk', role: 'member' },
      { name: 'Dylan Pritchard', email: 'pritchardd@cardiff.ac.uk', role: 'member' },
    ],
    invites: [],
  },
  {
    name: 'API Gateway Migration',
    description: 'Express 5 router hardening, JWT middleware testing, and MongoDB index tuning.',
    order: 6,
    minsAgo: 8640,
    members: [
      { name: 'Rhys Meredith', email: 'meredithr@cardiff.ac.uk', role: 'owner' },
      { name: 'Gustas Jarusevicius', email: 'jaruseviciusg@cardiff.ac.uk', role: 'member' },
      { name: 'Daniil Osadcenco', email: 'c24059454@cardiff.ac.uk', role: 'member' },
    ],
    invites: ['devops@cardiff.ac.uk'],
  },
];

function buildSeedTasksByProject() {
  return {
    DanTes: [
      {
        title: 'Verify MongoDB project sync on Kanban board',
        description: 'Confirm created projects load automatically inside the Kanban board dropdown.',
        type: 'feature',
        status: 'in-progress',
        assigneeUserId: 'c24059454@cardiff.ac.uk',
        dueOffset: 1,
        contextTool: 'Claude',
        context: '## Background\n\nValidating live project loading from /api/projects.\n\n## Pick up\n\nCheck task creation and status persistence.',
      },
      {
        title: 'Fix closed task reload state on Tasks Done',
        description: 'Ensure completed items remain closed after switching routes or refreshing.',
        type: 'bug',
        status: 'review',
        assigneeUserId: 'asifa4@cardiff.ac.uk',
        dueOffset: 0,
        contextTool: 'Cursor',
        context: '## Tried so far\n\nAdded MongoDB PATCH /api/tasks/:taskId and localStorage seed persistence.',
      },
      {
        title: 'Add team members role badge contrast check',
        description: 'Verify Owner, Developer, and Observer badges meet WCAG 2.2 AA contrast.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'wongf6@cardiff.ac.uk',
        dueOffset: -2,
        contextTool: 'ChatGPT',
        context: '## Pick up\n\nVerified in both light and dark modes.',
      },
      {
        title: 'Prepare sprint 2 demo script and seed dataset',
        description: 'Populate database tables with realistic projects, tasks, and deliverables.',
        type: 'feature',
        status: 'todo',
        assigneeUserId: 'jaruseviciusg@cardiff.ac.uk',
        dueOffset: 3,
        contextTool: null,
        context: '',
      },
    ],
    'CM6311 Group 10 Tracker': [
      {
        title: 'Implement colorblind-safe Kanban status palette',
        description: 'Support Deuteranopia/Protanopia palette toggle in Preferences.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'c24059454@cardiff.ac.uk',
        dueOffset: -3,
        contextTool: 'Claude',
        context: '## Background\n\nSwaps red/green indicators for blue, amber, and magenta tokens.',
      },
      {
        title: 'Wire keyboard shortcut N to new Kanban task modal',
        description: 'Allow opening the Add Task modal with N when shortcuts are enabled.',
        type: 'feature',
        status: 'review',
        assigneeUserId: 'wongf6@cardiff.ac.uk',
        dueOffset: 2,
        contextTool: 'Cursor',
        context: '## Constraints\n\nIgnore key presses when focus is inside inputs or textareas.',
      },
      {
        title: 'Fix focus outline clipping on compact board cards',
        description: 'Ensure 2px focus-visible outline is never clipped by overflow-x-auto.',
        type: 'bug',
        status: 'in-progress',
        assigneeUserId: 'kokil@cardiff.ac.uk',
        dueOffset: -1,
        contextTool: 'ChatGPT',
        context: '## Background\n\nOverdue bug identified during keyboard audit.',
      },
      {
        title: 'Connect ProjectPopup quick links to Kanban & Members',
        description: 'Replace stale placeholder anchors with #kanban, #members, and #tasksitems.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'jaruseviciusg@cardiff.ac.uk',
        dueOffset: -4,
        contextTool: null,
        context: '',
      },
      {
        title: 'Document REST endpoints in project README',
        description: 'Update endpoint examples for /api/projects, /api/tasks, and /api/auth.',
        type: 'feature',
        status: 'todo',
        assigneeUserId: 'demo@example.com',
        dueOffset: 5,
        contextTool: null,
        context: '',
      },
    ],
    'Marketing Site Revamp': [
      {
        title: 'Fix mobile header search input overflow below 640px',
        description: 'Adjust responsive width so header controls wrap cleanly on narrow viewports.',
        type: 'bug',
        status: 'todo',
        assigneeUserId: 'kokil@cardiff.ac.uk',
        dueOffset: -1,
        contextTool: 'Claude',
        context: '## Background\n\nReported on 375px viewport checks.',
      },
      {
        title: 'Build hero section metric cards for sprint velocity',
        description: 'Display completed tasks, upcoming deadlines, and active projects.',
        type: 'feature',
        status: 'in-progress',
        assigneeUserId: 'bowenc@cardiff.ac.uk',
        dueOffset: 2,
        contextTool: 'ChatGPT',
        context: '',
      },
      {
        title: 'Audit alt text and ARIA labels across landing cards',
        description: 'Ensure every stat card and link provides descriptive screen-reader context.',
        type: 'feature',
        status: 'review',
        assigneeUserId: 'c24059454@cardiff.ac.uk',
        dueOffset: 4,
        contextTool: null,
        context: '',
      },
      {
        title: 'Publish updated Cardiff group branding assets',
        description: 'Export crisp SVG icons and favicon tokens for light/dark themes.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'demo@example.com',
        dueOffset: -5,
        contextTool: null,
        context: '',
      },
    ],
    'Design Systems Guild': [
      {
        title: 'Standardise WCAG 2.2 high-contrast border tokens',
        description: 'Raise border contrast to pure black/white edges in High Contrast mode.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'wongf6@cardiff.ac.uk',
        dueOffset: -2,
        contextTool: 'Claude',
        context: '',
      },
      {
        title: 'Fix reduced-motion toggle on sidebar width transition',
        description: 'Disable 200ms transition duration when Reduce Motion preference is active.',
        type: 'bug',
        status: 'in-progress',
        assigneeUserId: 'c24059454@cardiff.ac.uk',
        dueOffset: 0,
        contextTool: 'Cursor',
        context: '',
      },
      {
        title: 'Create reusable status lozenge guidelines',
        description: 'Pair icons with color labels for overdue, due soon, and completed states.',
        type: 'feature',
        status: 'todo',
        assigneeUserId: 'meredithr@cardiff.ac.uk',
        dueOffset: 6,
        contextTool: null,
        context: '',
      },
      {
        title: 'Review form error aria-describedby bindings',
        description: 'Verify every modal input announces validation errors to assistive tech.',
        type: 'feature',
        status: 'review',
        assigneeUserId: 'asifa4@cardiff.ac.uk',
        dueOffset: 3,
        contextTool: null,
        context: '',
      },
    ],
    'Portfolio Site': [
      {
        title: 'Prepare portfolio review presentation deck',
        description: 'Include architecture diagram, MongoDB schema overview, and live demo flow.',
        type: 'feature',
        status: 'in-progress',
        assigneeUserId: 'jaruseviciusg@cardiff.ac.uk',
        dueOffset: 2,
        contextTool: 'ChatGPT',
        context: '',
      },
      {
        title: 'Fix broken markdown code block wrapping on mobile',
        description: 'Add overflow-wrap: anywhere to context preview containers.',
        type: 'bug',
        status: 'todo',
        assigneeUserId: 'pritchardd@cardiff.ac.uk',
        dueOffset: 4,
        contextTool: null,
        context: '',
      },
      {
        title: 'Write API documentation for project invite route',
        description: 'Document POST /api/projects/:id/invite request and error responses.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'bowenc@cardiff.ac.uk',
        dueOffset: -1,
        contextTool: 'Claude',
        context: '',
      },
    ],
    'Mobile App Sprint': [
      {
        title: 'Prototype offline task queue for mobile Kanban',
        description: 'Queue status patches locally and sync when connectivity returns.',
        type: 'feature',
        status: 'todo',
        assigneeUserId: 'asifa4@cardiff.ac.uk',
        dueOffset: 7,
        contextTool: 'Cursor',
        context: '',
      },
      {
        title: 'Fix touch drag conflict with horizontal board scroll',
        description: 'Ensure single-pointer column move menu works reliably on touchscreens.',
        type: 'bug',
        status: 'in-progress',
        assigneeUserId: 'meredithr@cardiff.ac.uk',
        dueOffset: 1,
        contextTool: null,
        context: '',
      },
      {
        title: 'Verify tap target size >= 24x24px on mobile filters',
        description: 'Audit every toolbar icon and chip close button on iOS/Android.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'pritchardd@cardiff.ac.uk',
        dueOffset: -6,
        contextTool: null,
        context: '',
      },
    ],
    'API Gateway Migration': [
      {
        title: 'Verify JWT attachUser runs before project routers',
        description: 'Confirm req.user is populated when Authorization Bearer header is present.',
        type: 'feature',
        status: 'done',
        assigneeUserId: 'meredithr@cardiff.ac.uk',
        dueOffset: -3,
        contextTool: 'Claude',
        context: '',
      },
      {
        title: 'Add compound index benchmark on KanbanTask projectId+status',
        description: 'Check query explain plan for 10k seeded tasks in MongoDB Atlas.',
        type: 'feature',
        status: 'review',
        assigneeUserId: 'jaruseviciusg@cardiff.ac.uk',
        dueOffset: 5,
        contextTool: null,
        context: '',
      },
      {
        title: 'Fix CORS preflight headers for custom Authorization requests',
        description: 'Validate OPTIONS requests from localhost:5173 pass cleanly.',
        type: 'bug',
        status: 'todo',
        assigneeUserId: 'c24059454@cardiff.ac.uk',
        dueOffset: 8,
        contextTool: null,
        context: '',
      },
    ],
  };
}

async function seed() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not defined in server/.env');
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB for seeding...');

  // 1. Seed Users
  let userCount = 0;
  for (const item of SEED_USERS) {
    let user = await User.findOne({ email: item.email }).select('+passwordHash');
    if (!user) {
      user = new User({
        name: item.name,
        email: item.email,
        lastLoginAt: minutesAgo(item.minsAgo),
      });
      await user.setPassword('password123');
    } else {
      user.name = item.name;
      if (!user.lastLoginAt) user.lastLoginAt = minutesAgo(item.minsAgo);
    }
    // Backfill: accounts seeded before setPassword existed must still log in.
    if (!user.passwordHash) await user.setPassword('password123');
    await user.save();
    userCount += 1;
  }

  // 2. Seed Projects
  const projectMap = new Map();
  for (const spec of SEED_PROJECTS) {
    let project = await Project.findOne({ name: spec.name, archived: { $ne: true } });
    if (!project) {
      project = await Project.create({
        name: spec.name,
        description: spec.description,
        order: spec.order,
        lastVisitedAt: minutesAgo(spec.minsAgo),
        members: spec.members,
        invites: spec.invites,
      });
    } else {
      project.description = spec.description;
      project.order = spec.order;
      project.lastVisitedAt = minutesAgo(spec.minsAgo);
      project.members = spec.members;
      project.invites = spec.invites;
      await project.save();
    }
    projectMap.set(spec.name, project);
  }

  // 3. Seed Tasks & update cached project counts
  const tasksByProject = buildSeedTasksByProject();
  let taskCount = 0;
  for (const [projectName, taskDefs] of Object.entries(tasksByProject)) {
    const project = projectMap.get(projectName);
    if (!project) continue;
    const projectId = String(project._id);

    for (const def of taskDefs) {
      const existing = await Task.findOne({ projectId, title: def.title });
      const dueDate = def.dueOffset === null ? null : offsetIsoDate(def.dueOffset);
      if (!existing) {
        await Task.create({
          projectId,
          title: def.title,
          description: def.description,
          type: def.type,
          status: def.status,
          assigneeUserId: def.assigneeUserId,
          dueDate,
          createdDate: offsetIsoDate(-7),
          context: def.context,
          contextTool: def.contextTool,
          contextUpdatedAt: def.context || def.contextTool ? new Date() : null,
        });
      }
      taskCount += 1;
    }

    const allProjectTasks = await Task.find({ projectId }).lean();
    const todayIso = offsetIsoDate(0);
    const total = allProjectTasks.length;
    const done = allProjectTasks.filter((t) => t.status === 'done').length;
    const overdue = allProjectTasks.filter(
      (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayIso
    ).length;
    project.tasksTotal = total;
    project.tasksDone = done;
    project.tasksOverdue = overdue;
    await project.save();
  }

  // 4. Seed Deliverables for each project
  let deliverableCount = 0;
  const baseUrl = 'https://git.cardiff.ac.uk/c23120649/cm6311-group-10';
  for (const [projectName, project] of projectMap.entries()) {
    const projectId = String(project._id);
    const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const deliverableGroups = [
      {
        type: 'presentation',
        links: [{ title: `${projectName} Sprint Slides`, url: `${baseUrl}/-/wikis/${slug}-slides` }],
      },
      {
        type: 'demo',
        links: [{ title: `${projectName} Live Demo`, url: 'http://localhost:5173/#kanban' }],
      },
      {
        type: 'report',
        links: [{ title: `${projectName} QA Report`, url: `${baseUrl}/-/wikis/${slug}-report` }],
      },
      {
        type: 'documentation',
        links: [{ title: `${projectName} Docs`, url: `${baseUrl}/-/blob/main/README.md` }],
      },
    ];
    for (const group of deliverableGroups) {
      await Deliverable.findOneAndUpdate(
        { projectId, type: group.type },
        { $set: { links: group.links } },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
      );
      deliverableCount += 1;
    }
  }

  console.log(
    `Seed complete: ${userCount} users, ${projectMap.size} projects, ${taskCount} seeded tasks checked/created, ${deliverableCount} deliverable groups.`
  );
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
