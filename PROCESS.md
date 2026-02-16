# Process

## What I Built

I built a **Bookmark Manager MCP Server** — a small Node.js service that plugs into Claude Code via the Model Context Protocol. It exposes two tools (`save_bookmark` and `search_bookmarks`) and one resource (`bookmarks://list`) that let you manage bookmarks entirely through conversation.

### Design Decisions

- **File-based JSON storage** over a database. For a personal bookmark tool, a single `bookmarks.json` file keeps things simple — no setup, no migrations, no extra dependencies. The tradeoff is that it won't scale to thousands of entries, but for a personal tool that's fine.
- **ES modules** (`"type": "module"`) to align with modern Node.js conventions and the MCP SDK's design.
- **Stdio transport** instead of HTTP. Since Claude Code spawns the server as a child process, stdin/stdout communication is the simplest and most reliable approach — no ports to configure, no networking overhead.
- **Zod schema validation** (bundled with the MCP SDK) for input validation. This gives automatic type checking and clear error messages without adding another dependency.

## How Claude Code Helped

### 1. Scaffolding the server structure

Prompting Claude Code with something like *"Create an MCP server that manages bookmarks with save and search tools"* generated the initial `index.js` with the correct SDK imports, tool registrations, and transport setup. This saved significant time compared to reading through SDK documentation from scratch.

### 2. Defining tool schemas

Asking Claude Code to *"Add a save_bookmark tool that takes a URL, optional title, and comma-separated tags"* produced the Zod schema definitions and the handler logic together. Getting the schema shape right on the first try meant the tools worked immediately when tested from Claude Code.

### 3. Debugging and iterating

When something didn't work as expected, describing the error to Claude Code — like *"The server starts but the tools don't appear"* — led to quick diagnosis. Claude Code could read the server code, spot configuration issues, and suggest fixes in context.

## Debugging Journey

### Server not connecting

Early on, the server would start without errors but Claude Code couldn't see the tools. The issue turned out to be a configuration problem — the MCP server entry in the config needed the correct `cwd` (working directory) so that `node index.js` could find the file. Adding the absolute path to the server's directory fixed it.

### Bookmarks not persisting

After saving a bookmark, restarting the server would lose data. The initial implementation loaded bookmarks on startup but wasn't writing them back to disk after each save. Adding `writeFileSync` after every modification to `bookmarks.json` solved the persistence issue.

### ES module path resolution

Using `__dirname` (a CommonJS global) in an ES module caused a runtime error. The fix was to derive the directory path from `import.meta.url` using `fileURLToPath` and `path.dirname`, which is the standard approach for ES modules.

## How MCP Works

MCP (Model Context Protocol) is a standard that lets AI assistants like Claude connect to external services in a structured way. Here's how the pieces fit together:

1. **The Host** (Claude Code) is the application the user interacts with. It manages connections to one or more MCP servers.

2. **The Server** (this bookmark manager) is a lightweight process that declares what it can do — its **tools** (actions the AI can invoke, like saving a bookmark), **resources** (data the AI can read, like the full bookmark list), and optionally **prompts** (reusable templates).

3. **The Transport** layer handles communication between host and server. In this project, that's stdio — the host spawns the server as a child process and they talk over stdin/stdout using JSON-RPC messages.

4. **The Protocol** defines the message format. When Claude decides it needs to save a bookmark, it sends a JSON-RPC request specifying the tool name and arguments. The server validates the input, performs the action, and sends back a response. Claude then interprets the result and presents it to the user.

The key insight is that MCP separates *what the AI can do* from *how the AI decides to do it*. The server just declares capabilities and handles requests — it doesn't need to know anything about the AI model. And Claude doesn't need to know the implementation details — it just sees tool names, descriptions, and schemas.

## What I'd Do Differently

- **Add delete and edit tools from the start.** A bookmark manager without the ability to remove or update entries feels incomplete. I'd prioritize these alongside save and search.
- **Use tags more effectively.** Right now tags are stored but there's no dedicated "list by tag" or "show all tags" tool. Adding a `list_tags` tool would make the tagging system more useful.
- **Add duplicate detection.** Saving the same URL twice silently creates a duplicate. A simple check on save — with an option to overwrite — would improve the experience.
- **Write tests early.** The server is simple enough that manual testing worked, but even a few automated tests for the save/search logic would have caught edge cases faster and given more confidence when making changes.
- **Explore the resource system more.** I only used one resource (`bookmarks://list`). MCP resources can be dynamic and templated — for example, `bookmarks://tag/{tagName}` could return bookmarks filtered by tag. I'd experiment with this pattern earlier.
