// client/src/pages/AllPrompts.jsx
// The Prompt Library of ALL the projects the user is a member of (#allprompts, linked from the sidebar).
// It is the same page as the Prompt Library of one project (Prompts.jsx), just with a different scope.

import { PromptLibrary } from './Prompts';

export default function AllPrompts() {
  return <PromptLibrary scope="all" />;
}