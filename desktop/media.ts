import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { checkedFile, sourceFile } from "../shared/files";
import { mime } from "./catalog";
import type { LibraryEntry } from "../shared/model";

export async function mediaResponse(
  request: Request,
  items: Map<string, LibraryEntry>,
) {
  try {
    const url = new URL(request.url);
    const match = /^\/([a-f0-9]{24})\/(media|cover)$/.exec(url.pathname);
    if (
      !match ||
      url.host !== "library" ||
      !["GET", "HEAD"].includes(request.method)
    )
      return new Response(null, { status: 404 });
    const item = items.get(match[1]);
    if (!item) return new Response(null, { status: 404 });
    if (
      match[2] === "media" &&
      (item.unavailable || (item.kind !== "scene" && item.kind !== "video"))
    )
      return new Response(null, { status: 415 });
    const file =
      match[2] === "cover"
        ? await checkedFile(item.root, item.cover || "")
        : await sourceFile({
            root: item.root,
            entry: item.entry,
            kind: item.kind === "scene" ? "scene" : "video",
          });
    const { size } = await stat(file);
    const headers: Record<string, string> = {
      "Content-Type": mime(file),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    };
    let start = 0,
      end = size - 1;
    const range = request.headers.get("range");
    if (range) {
      const bytes = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!bytes || (!bytes[1] && !bytes[2]))
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + size },
        });
      start = bytes[1]
        ? Number(bytes[1])
        : Math.max(0, size - Number(bytes[2]));
      end =
        bytes[1] && bytes[2] ? Math.min(Number(bytes[2]), size - 1) : size - 1;
      if (!Number.isSafeInteger(start) || start > end || start >= size)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + size },
        });
      headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
    }
    headers["Content-Length"] = String(Math.max(0, end - start + 1));
    if (request.method === "HEAD" || !size)
      return new Response(null, { status: range ? 206 : 200, headers });
    const stream = createReadStream(file, {
      start,
      end,
      signal: request.signal,
    });
    return new Response(
      Readable.toWeb(stream) as ReadableStream<Uint8Array<ArrayBuffer>>,
      { status: range ? 206 : 200, headers },
    );
  } catch {
    return new Response(null, { status: 404 });
  }
}
