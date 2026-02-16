// ============================================================
// Bookmark Manager — MCP Server
// ============================================================
// This is a simple Model Context Protocol (MCP) server that
// lets Claude Code save and search bookmarks.
//
// It exposes:
//   Tools:    save_bookmark    – save a URL with an optional title & tags
//             search_bookmarks – search bookmarks by keyword
//   Resource: bookmarks://list – returns every saved bookmark
// ============================================================

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";              // zod is bundled with the SDK
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

// ---------- helpers for persisting bookmarks to a JSON file ----------

// __dirname equivalent for ES modules
const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(__dirname, "bookmarks.json");

// Load bookmarks from disk (or start with an empty array)
function loadBookmarks() {
  if (existsSync(DATA_FILE)) {
    return JSON.parse(readFileSync(DATA_FILE, "utf-8"));
  }
  return [];
}

// Save the bookmarks array back to disk
function saveBookmarks(bookmarks) {
  writeFileSync(DATA_FILE, JSON.stringify(bookmarks, null, 2));
}

// ---------- create the MCP server ----------

const server = new McpServer({
  name: "Bookmark-Manager",       // visible name in Claude Code
  version: "1.0.0",
});

// ========================
// Tool 1: save_bookmark
// ========================
// Saves a new bookmark with a URL, optional title, and optional tags.

server.tool(
  "save_bookmark",                               // tool name
  "Save a URL as a bookmark with optional title and tags",  // description
  {
    // --- input schema (validated automatically by zod) ---
    url:   z.string().url().describe("The URL to bookmark"),
    title: z.string().optional().describe("A short title for the bookmark"),
    tags:  z.string().optional().describe("Comma-separated tags, e.g. 'work,reference'"),
  },
  async ({ url, title, tags }) => {
    // Load existing bookmarks
    const bookmarks = loadBookmarks();

    // Build the new bookmark object
    const bookmark = {
      id: bookmarks.length + 1,
      url,
      title: title || url,                       // fall back to URL if no title
      tags: tags ? tags.split(",").map(t => t.trim()) : [],
      created: new Date().toISOString(),
    };

    // Save to disk
    bookmarks.push(bookmark);
    saveBookmarks(bookmarks);

    // Return a confirmation to Claude
    return {
      content: [
        {
          type: "text",
          text: `Bookmark saved!\n\n` +
                `  ID:    ${bookmark.id}\n` +
                `  URL:   ${bookmark.url}\n` +
                `  Title: ${bookmark.title}\n` +
                `  Tags:  ${bookmark.tags.length ? bookmark.tags.join(", ") : "(none)"}`,
        },
      ],
    };
  }
);

// ========================
// Tool 2: search_bookmarks
// ========================
// Searches bookmarks by keyword — matches against URL, title, and tags.

server.tool(
  "search_bookmarks",
  "Search saved bookmarks by keyword (matches URL, title, and tags)",
  {
    query: z.string().describe("The search keyword"),
  },
  async ({ query }) => {
    const bookmarks = loadBookmarks();
    const q = query.toLowerCase();

    // Simple case-insensitive search across all fields
    const results = bookmarks.filter((b) => {
      return (
        b.url.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    if (results.length === 0) {
      return {
        content: [{ type: "text", text: `No bookmarks found for "${query}".` }],
      };
    }

    // Format the results as a readable list
    const list = results
      .map((b) => `• [${b.id}] ${b.title}\n  ${b.url}\n  Tags: ${b.tags.join(", ") || "(none)"}`)
      .join("\n\n");

    return {
      content: [
        {
          type: "text",
          text: `Found ${results.length} bookmark(s):\n\n${list}`,
        },
      ],
    };
  }
);

// ========================
// Resource: bookmarks://list
// ========================
// A resource that returns ALL bookmarks. Claude can read this
// at any time without explicitly calling a tool.

server.resource(
  "all-bookmarks",               // internal resource name
  "bookmarks://list",            // URI that Claude uses to read it
  "List of every saved bookmark",
  async () => {
    const bookmarks = loadBookmarks();

    if (bookmarks.length === 0) {
      return {
        contents: [
          {
            uri: "bookmarks://list",
            text: "No bookmarks saved yet.",
            mimeType: "text/plain",
          },
        ],
      };
    }

    return {
      contents: [
        {
          uri: "bookmarks://list",
          text: JSON.stringify(bookmarks, null, 2),
          mimeType: "application/json",
        },
      ],
    };
  }
);

// ---------- start the server ----------
// MCP uses stdio (stdin/stdout) to communicate with Claude Code.

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Bookmark Manager MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
