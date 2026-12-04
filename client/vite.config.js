import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Vitest has the same API as Jest (describe/test/expect, vi.fn = jest.fn).
  // Only *.spec.* files run here; the older *.test.js files use node:test.
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.spec.{js,jsx}'],
    coverage: {
      provider: 'v8',
      include: [
        'src/components/dashboard/**',
        'src/utils/activityFeed.js',
        'src/utils/mentionAlerts.js',
        'src/utils/assignedTaskAlerts.js',
        'src/utils/recentViews.js',
        'src/utils/timeAgo.js',
        'src/utils/deadline.js',
        'src/utils/formatDate.js',
        'src/utils/taskFilters.js',
        'src/utils/toast.js',
        'src/utils/toasts.js',
        'src/utils/platform.js',
        'src/utils/memberLinks.js',
        'src/utils/taskLinks.js',
        'src/utils/recentProjects.js',
        'src/utils/useCopy.js',
        'src/utils/preferences.js',
        'src/utils/useKanbanLoad.js',
        'src/utils/useKanbanSave.js',
        'src/utils/useKanbanDialog.js',
        'src/utils/useKanbanShortcuts.js',
        'src/api/**',
        'src/pages/Login.jsx',
        'src/pages/Signup.jsx',
        'src/pages/ResetPassword.jsx',
        'src/pages/Activity.jsx',
        'src/pages/Invitations.jsx',
        'src/pages/ProjectBoard.jsx',
        'src/components/kanban/ProjectCalendar.jsx',
        'src/components/TaskWorkspace.jsx',

        // SPRINT 6 - Include membership and profile coverage.
        'src/components/members/**',
        'src/components/profile/**',
        'src/pages/Members.jsx',
        'src/pages/MemberProfile.jsx',
        'src/pages/MyProfile.jsx',
        'src/api/membersApi.js',
        'src/api/profile.js',
        'src/components/UserAvatar.jsx',
      ],
      exclude: ['src/**/*.test.js', 'src/**/*.spec.*'],
    },
  },
})