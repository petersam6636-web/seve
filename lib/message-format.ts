export type MessageTextAlignment = "left" | "center" | "right" | "justify";

const FORMAT_PREFIX = "\u2063ServeNext:message-format:v1:";
const FORMAT_TERMINATOR = "\u2063";
function isMessageTextAlignment(value: string): value is MessageTextAlignment {
  return (
    value === "left" ||
    value === "center" ||
    value === "right" ||
    value === "justify"
  );
}

export function encodeMessageContent(
  content: string | null,
  alignment: MessageTextAlignment = "left"
): string | null {
  if (content === null) return null;

  if (alignment !== "left") {
    return `${FORMAT_PREFIX}${alignment}${FORMAT_TERMINATOR}${content}`;
  }

  if (content.startsWith(FORMAT_PREFIX)) {
    return `${FORMAT_PREFIX}raw${FORMAT_TERMINATOR}${content}`;
  }

  return content;
}

export function decodeMessageContent(content: string): {
  content: string;
  alignment: MessageTextAlignment;
} {
  if (!content.startsWith(FORMAT_PREFIX)) {
    return { content, alignment: "left" };
  }

  const terminatorIndex = content.indexOf(
    FORMAT_TERMINATOR,
    FORMAT_PREFIX.length
  );
  if (terminatorIndex === -1) {
    return { content, alignment: "left" };
  }

  const value = content.slice(FORMAT_PREFIX.length, terminatorIndex);
  const text = content.slice(terminatorIndex + FORMAT_TERMINATOR.length);
  if (value === "raw") return { content: text, alignment: "left" };
  if (!isMessageTextAlignment(value)) {
    return { content, alignment: "left" };
  }

  return { content: text, alignment: value };
}
