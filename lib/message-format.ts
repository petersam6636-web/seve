export type MessageTextAlignment = "left" | "center" | "right" | "justify";

export interface MessageTextFormatting {
  alignment: MessageTextAlignment;
  bold: boolean;
  italic: boolean;
}

export interface MessageTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

const FORMAT_V2_PREFIX = "\u2063ServeNext:message-format:v2:";
const FORMAT_V3_PREFIX = "\u2063ServeNext:message-format:v3:";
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
  formatting: Partial<MessageTextFormatting> & {
    runs?: MessageTextRun[];
  } = {}
): string | null {
  if (content === null) return null;

  const alignment = formatting.alignment ?? "left";
  const bold = formatting.bold ?? false;
  const italic = formatting.italic ?? false;
  const runs = formatting.runs?.filter((run) => run.text.length > 0);
  if (
    runs?.some((run) => run.bold || run.italic) &&
    runs.map((run) => run.text).join("") === content
  ) {
    const metadata = JSON.stringify({
      alignment,
      runs: runs.map(({ text, bold, italic: runItalic }) => ({
        text,
        bold,
        italic: runItalic,
      })),
    });
    return `${FORMAT_V3_PREFIX}${metadata}${FORMAT_TERMINATOR}${content}`;
  }

  if (!bold && !italic && alignment === "left") {
    if (
      content.startsWith(FORMAT_V1_PREFIX) ||
      content.startsWith(FORMAT_V2_PREFIX) ||
      content.startsWith(FORMAT_V3_PREFIX)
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
): { content: string; runs?: MessageTextRun[] } & MessageTextFormatting {
  if (content.startsWith(FORMAT_V3_PREFIX)) {
    const terminatorIndex = content.indexOf(
      FORMAT_TERMINATOR,
      FORMAT_V3_PREFIX.length
    );
    if (terminatorIndex !== -1) {
      const metadata = content.slice(FORMAT_V3_PREFIX.length, terminatorIndex);
      const text = content.slice(terminatorIndex + FORMAT_TERMINATOR.length);
      try {
        const parsed: unknown = JSON.parse(metadata);
        if (
          typeof parsed === "object" &&
          parsed !== null &&
          "alignment" in parsed &&
          "runs" in parsed &&
          typeof parsed.alignment === "string" &&
          isMessageTextAlignment(parsed.alignment) &&
          Array.isArray(parsed.runs)
        ) {
          const runs = parsed.runs.filter(
            (run): run is MessageTextRun =>
              typeof run === "object" &&
              run !== null &&
              "text" in run &&
              typeof run.text === "string" &&
              "bold" in run &&
              typeof run.bold === "boolean" &&
              "italic" in run &&
              typeof run.italic === "boolean"
          );
          if (runs.map((run) => run.text).join("") === text) {
            return {
              content: text,
              alignment: parsed.alignment,
              bold: false,
              italic: false,
              runs,
            };
          }
        }
      } catch {
        return { content, ...defaultFormatting() };
      }
    }
    return { content, ...defaultFormatting() };
  }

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
