export type MessageTextAlignment = "left" | "center" | "right" | "justify";

export interface MessageTextFormatting {
  alignment: MessageTextAlignment;
  bold: boolean;
  italic: boolean;
}

const FORMAT_V2_PREFIX = "\u2063ServeNext:message-format:v2:";
const FORMAT_V1_PREFIX = "\u2063ServeNext:message-format:v1:";
const FORMAT_TERMINATOR = "\u2063";

function isMessageTextAlignment(value: string): value is MessageTextAlignment {
  return (
    value === "left" ||
    value === "center" ||
    value === "right" ||
    value === "justify"
  );
}

function defaultFormatting(): MessageTextFormatting {
  return { alignment: "left", bold: false, italic: false };
}

export function encodeMessageContent(
  content: string | null,
  formatting: Partial<MessageTextFormatting> = {}
): string | null {
  if (content === null) return null;

  const alignment = formatting.alignment ?? "left";
  const bold = formatting.bold ?? false;
  const italic = formatting.italic ?? false;
  if (!bold && !italic && alignment === "left") {
    if (
      content.startsWith(FORMAT_V1_PREFIX) ||
      content.startsWith(FORMAT_V2_PREFIX)
    ) {
      return `${FORMAT_V2_PREFIX}raw${FORMAT_TERMINATOR}${content}`;
    }
    return content;
  }

  const metadata = `${alignment}:${bold ? "1" : "0"}:${italic ? "1" : "0"}`;
  return `${FORMAT_V2_PREFIX}${metadata}${FORMAT_TERMINATOR}${content}`;
}

export function decodeMessageContent(
  content: string
): { content: string } & MessageTextFormatting {
  if (content.startsWith(FORMAT_V2_PREFIX)) {
    const terminatorIndex = content.indexOf(
      FORMAT_TERMINATOR,
      FORMAT_V2_PREFIX.length
    );
    if (terminatorIndex !== -1) {
      const metadata = content.slice(FORMAT_V2_PREFIX.length, terminatorIndex);
      const text = content.slice(terminatorIndex + FORMAT_TERMINATOR.length);
      if (metadata === "raw") {
        return { content: text, ...defaultFormatting() };
      }

      const [alignment, bold, italic] = metadata.split(":");
      if (
        alignment &&
        isMessageTextAlignment(alignment) &&
        (bold === "0" || bold === "1") &&
        (italic === "0" || italic === "1")
      ) {
        return {
          content: text,
          alignment,
          bold: bold === "1",
          italic: italic === "1",
        };
      }
    }
    return { content, ...defaultFormatting() };
  }

  if (content.startsWith(FORMAT_V1_PREFIX)) {
    const terminatorIndex = content.indexOf(
      FORMAT_TERMINATOR,
      FORMAT_V1_PREFIX.length
    );
    if (terminatorIndex !== -1) {
      const alignment = content.slice(FORMAT_V1_PREFIX.length, terminatorIndex);
      const text = content.slice(terminatorIndex + FORMAT_TERMINATOR.length);
      if (alignment === "raw") {
        return { content: text, ...defaultFormatting() };
      }
      if (isMessageTextAlignment(alignment)) {
        return { content: text, ...defaultFormatting(), alignment };
      }
    }
  }

  return { content, ...defaultFormatting() };
}
