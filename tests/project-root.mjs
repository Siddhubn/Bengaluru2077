// Tests used to live at the repository root. Keep module-relative fixture
// reads and tsx dynamic imports rooted at the same location after moving
// the suites into their domain folders (independent of the process cwd).
export const repositoryFixtureUrl=new URL('../package.json',import.meta.url).href;
