
"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import {
  Plus,
  Send,
  Image as ImageIcon,
  FileText,
  File as FileIcon,
  Music2,
  X,
  LoaderCircle,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
} from "lucide-react";
import type {
  MessageTextAlignment,
  MessageTextRun,
} from "@/lib/message-format";

// ============================================
// TYPES
// ============================================

export interface ChatInputPayload {
  content: string;
  attachments: File[];
  text_alignment?: MessageTextAlignment;
  text_bold?: boolean;
  text_italic?: boolean;
  text_runs?: MessageTextRun[];
}

export interface ChatInputProps {
  onSend: (payload: ChatInputPayload) => void | Promise<void>;
  theme?: "light" | "dark";
  placeholder?: string;
  disabled?: boolean;
  isSending?: boolean;
  maxAttachments?: number;
  onSendError?: (error: unknown) => void;
  onTypingChange?: (isTyping: boolean) => void;
  contentMaxWidthClassName?: string;
}

type AttachmentKind = "image" | "pdf" | "file" | "audio";
type AlignmentOption = {
  value: MessageTextAlignment;
  label: string;
  icon: typeof AlignLeft;
};

interface AttachmentOption {
  type: AttachmentKind;
  label: string;
  description: string;
  icon: typeof ImageIcon;
}

// ============================================
// CONSTANTS
// ============================================

const ATTACHMENT_OPTIONS: AttachmentOption[] = [
  {
    type: "image",
    label: "Photos and images",
    description: "JPG, PNG, WEBP and more",
    icon: ImageIcon,
  },
  {
    type: "pdf",
    label: "PDF document",
    description: "Choose a PDF document",
    icon: FileText,
  },
  {
    type: "file",
    label: "Upload file",
    description: "Choose any file",
    icon: FileIcon,
  },
  {
    type: "audio",
    label: "Audio",
    description: "MP3, WAV and other audio",
    icon: Music2,
  },
];

const ALIGNMENT_OPTIONS: AlignmentOption[] = [
  { value: "left", label: "Align left", icon: AlignLeft },
  { value: "center", label: "Center", icon: AlignCenter },
  { value: "right", label: "Align right", icon: AlignRight },
  { value: "justify", label: "Justify", icon: AlignJustify },
];

// ============================================
// HELPERS
// ============================================

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function readFormattedEditor(editor: HTMLDivElement): {
  content: string;
  runs: MessageTextRun[];
} {
  const runs: MessageTextRun[] = [];
  let content = "";

  const append = (text: string, bold: boolean, italic: boolean) => {
    if (!text) return;
    content += text;
    const previous = runs[runs.length - 1];
    if (previous && previous.bold === bold && previous.italic === italic) {
      previous.text += text;
    } else {
      runs.push({ text, bold, italic });
    }
  };

  const visit = (node: Node, bold = false, italic = false): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? "", bold, italic);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === "BR") {
      append("\n", bold, italic);
      return;
    }

    const block = node.tagName === "DIV" || node.tagName === "P";
    if (block && content.length > 0 && !content.endsWith("\n")) {
      append("\n", bold, italic);
    }
    const isBold =
      bold ||
      node.tagName === "B" ||
      node.tagName === "STRONG" ||
      node.style.fontWeight === "bold" ||
      Number(node.style.fontWeight) >= 600;
    const isItalic =
      italic ||
      node.tagName === "I" ||
      node.tagName === "EM" ||
      node.style.fontStyle === "italic";
    node.childNodes.forEach((child) => visit(child, isBold, isItalic));
    if (block && content.length > 0 && !content.endsWith("\n")) {
      append("\n", isBold, isItalic);
    }
  };

  editor.childNodes.forEach((child) => visit(child));
  if (content.endsWith("\n")) {
    content = content.slice(0, -1);
    const lastRun = runs[runs.length - 1];
    if (lastRun?.text.endsWith("\n")) {
      lastRun.text = lastRun.text.slice(0, -1);
      if (!lastRun.text) runs.pop();
    }
  }
  return { content, runs };
}

function getFileIcon(file: File) {
  if (file.type.startsWith("image/")) return ImageIcon;

  if (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  ) {
    return FileText;
  }

  if (file.type.startsWith("audio/")) return Music2;

  return FileIcon;
}

// ============================================
// CHAT INPUT COMPONENT
// ============================================

export default function ChatInput({
  onSend,
  theme = "light",
  placeholder = "Message...",
  disabled = false,
  isSending = false,
  maxAttachments = 10,
  onSendError,
  onTypingChange,
  contentMaxWidthClassName = "max-w-3xl",
}: ChatInputProps) {
  const isDark = theme === "dark";
  const [content, setContent] = useState("");
  const [textAlignment, setTextAlignment] =
    useState<MessageTextAlignment>("left");
  const [textBold, setTextBold] = useState(false);
  const [textItalic, setTextItalic] = useState(false);
  const [textRuns, setTextRuns] = useState<MessageTextRun[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [imagePreviews, setImagePreviews] = useState<
    { file: File; url: string }[]
  >([]);

  const editorRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const busy = disabled || isSending || submitting;

  const canSend =
    content.trim().length > 0 || attachments.length > 0;

  useEffect(() => {
    const previews = attachments
      .filter((file) => file.type.startsWith("image/"))
      .map((file) => ({ file, url: URL.createObjectURL(file) }));

    setImagePreviews(previews);

    return () => {
      previews.forEach(({ url }) => URL.revokeObjectURL(url));
    };
  }, [attachments]);

  // ============================================
  // CLOSE ATTACHMENT MENU ON OUTSIDE CLICK
  // ============================================

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event: PointerEvent) => {
      if (
        composerRef.current &&
        !composerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener(
      "pointerdown",
      handleOutsideClick
    );

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [menuOpen]);

  // ============================================
  // OPEN FILE PICKER
  // ============================================

  const openFilePicker = (type: AttachmentKind) => {
    setMenuOpen(false);

    const inputs = {
      image: imageInputRef,
      pdf: pdfInputRef,
      file: fileInputRef,
      audio: audioInputRef,
    };

    inputs[type].current?.click();
  };

  const readEditorContent = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const snapshot = readFormattedEditor(editor);
    setContent(snapshot.content);
    setTextRuns(snapshot.runs);
    setTextBold(document.queryCommandState("bold"));
    setTextItalic(document.queryCommandState("italic"));
  };

  const applyInlineFormat = (format: "bold" | "italic") => {
    editorRef.current?.focus();
    document.execCommand(format, false);
    readEditorContent();
    setMenuOpen(false);
  };

  // ============================================
  // SELECT ATTACHMENTS
  // ============================================

  const addFiles = (selectedFiles: File[]) => {
    if (busy || selectedFiles.length === 0) return;

    setAttachments((current) => {
      const seen = new Set(
        current.map(
          (file) => `${file.name}-${file.size}-${file.lastModified}`
        )
      );
      const next = [...current];

      for (const file of selectedFiles) {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (seen.has(key) || next.length >= maxAttachments) continue;
        seen.add(key);
        next.push(file);
      }

      return next;
    });
  };

  const handleFilesSelected = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFiles = Array.from(
      event.currentTarget.files ?? []
    );
    addFiles(selectedFiles);
    // Allows selecting the same file again.
    event.currentTarget.value = "";
  };

  const containsFiles = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!containsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!containsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy) event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!containsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    setIsDraggingFiles(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!containsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingFiles(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  // ============================================
  // REMOVE ATTACHMENT
  // ============================================

  const removeAttachment = (index: number) => {
    setAttachments((current) =>
      current.filter((_, i) => i !== index)
    );
  };

  // ============================================
  // SEND MESSAGE
  // ============================================

  const handleSend = async () => {
    if (busy || !canSend) return;

    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    onTypingChange?.(false);
    try {
      setSubmitting(true);

      await onSend({
        content,
        attachments: [...attachments],
        text_alignment: textAlignment,
        text_bold: false,
        text_italic: false,
        text_runs: textRuns,
      });

      // Clear only after successful submission.
      setContent("");
      setTextAlignment("left");
      setTextBold(false);
      setTextItalic(false);
      setTextRuns([]);
      setAttachments([]);
      setMenuOpen(false);

      if (editorRef.current) editorRef.current.innerHTML = "";
      editorRef.current?.focus();
    } catch (error) {
      console.error("Message sending failed:", error);
      onSendError?.(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleContentChange = () => {
    readEditorContent();
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    const isTyping = Boolean(editorRef.current?.textContent?.trim());
    onTypingChange?.(isTyping);
    if (isTyping && onTypingChange) {
      typingTimerRef.current = window.setTimeout(() => {
        typingTimerRef.current = null;
        onTypingChange(false);
      }, 2_400);
    }
  };

  const handleEditorBlur = () => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    onTypingChange?.(false);
  };

  useEffect(
    () => () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
      }
      onTypingChange?.(false);
    },
    [onTypingChange]
  );

  // ============================================
  // UI
  // ============================================

  return (
    <div className="w-full px-3 pb-3 sm:px-4 sm:pb-4">
      <div className={`mx-auto w-full ${contentMaxWidthClassName}`}>

        <div
          ref={composerRef}
          className="relative"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {isDraggingFiles && !busy && (
            <div
              aria-live="polite"
              className={`pointer-events-none absolute inset-0 z-[60] flex items-center justify-center rounded-[28px] border-2 border-dashed text-sm font-semibold ${
                isDark
                  ? "border-[#A78BFA] bg-[#151225]/95 text-[#F5F3FF]"
                  : "border-[#7C3AED] bg-white/95 text-[#191329]"
              }`}
            >
              Drop files to attach
            </div>
          )}

          {/* =====================================
              ATTACHMENT POPUP
          ====================================== */}

          {menuOpen && (
            <div
              role="menu"
              aria-label="Choose an attachment"
              className={`absolute bottom-[calc(100%+12px)] left-0 z-50
                w-[250px] max-w-[calc(100vw-24px)] max-h-[68vh]
                overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl p-1
                shadow-[0_12px_45px_rgba(0,0,0,0.16)]
                ring-1 chat-pop-in ${
                isDark
                  ? "bg-[#201A35] text-[#F5F3FF] shadow-black/40 ring-[#302844]"
                  : "bg-white text-[#191329] shadow-slate-900/15 ring-[#E8E2F0]"
              }`}
            >
              <div className="px-2 pb-1 pt-1">
                <p className={`text-[10px] font-semibold ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                  ATTACH FILES
                </p>
              </div>

              <div className="space-y-0.5">
                {ATTACHMENT_OPTIONS.map((option) => {
                  const Icon = option.icon;

                  return (
                  <button
                      key={option.type}
                      type="button"
                      role="menuitem"
                      disabled={
                        busy ||
                        attachments.length >= maxAttachments
                      }
                      onClick={() =>
                        openFilePicker(option.type)
                      }
                      className={`flex w-full items-center gap-2
                        rounded-lg px-2 py-1.5 text-left
                        transition-colors disabled:cursor-not-allowed
                        disabled:opacity-40 ${
                        isDark
                          ? "hover:bg-white/[0.07]"
                          : "hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <div
                      className={`flex size-7 shrink-0 items-center
                        justify-center rounded-lg ${
                          isDark
                            ? "bg-white/[0.08] text-[#C4B5FD]"
                            : "bg-[#F1EDFA] text-[#7C3AED]"
                        }`}
                      >
                        <Icon size={16} strokeWidth={1.8} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-medium ${isDark ? "text-[#F5F3FF]" : "text-[#191329]"}`}>
                          {option.label}
                        </p>

                        <p className={`text-[10px] leading-4 ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                          {option.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                role="none"
                className={`mt-1 border-t pt-1.5 ${
                  isDark ? "border-[#302844]" : "border-[#E8E2F0]"
                }`}
              >
                <p className={`px-2 pb-1 text-[10px] font-semibold ${
                  isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                }`}>
                  FORMAT TEXT
                </p>
                <div className="grid grid-cols-4 gap-0.5">
                  {ALIGNMENT_OPTIONS.map(({ value, label, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      disabled={busy}
                      role="menuitemradio"
                      aria-label={label}
                      aria-checked={textAlignment === value}
                      title={label}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setTextAlignment(value);
                        setMenuOpen(false);
                      }}
                      className={`flex h-7 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        textAlignment === value
                          ? "bg-[#7C3AED] text-white"
                          : isDark
                            ? "text-[#C4B5FD] hover:bg-white/[0.07]"
                            : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <Icon size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    role="menuitemcheckbox"
                    aria-label="Bold"
                    aria-checked={textBold}
                    title="Bold"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyInlineFormat("bold")}
                    className={`flex h-7 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      textBold
                        ? "bg-[#7C3AED] text-white"
                        : isDark
                          ? "text-[#C4B5FD] hover:bg-white/[0.07]"
                          : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                    }`}
                  >
                    <Bold size={14} aria-hidden="true" />
                    <span>Bold</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    role="menuitemcheckbox"
                    aria-label="Italic"
                    aria-checked={textItalic}
                    title="Italic"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyInlineFormat("italic")}
                    className={`flex h-7 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      textItalic
                        ? "bg-[#7C3AED] text-white"
                        : isDark
                          ? "text-[#C4B5FD] hover:bg-white/[0.07]"
                          : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                    }`}
                  >
                    <Italic size={14} aria-hidden="true" />
                    <span>Italic</span>
                  </button>
                </div>
              </div>

              <div className="px-2 pb-1 pt-1">
                <p className={`text-[9px] ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                  Up to {maxAttachments} attachments
                </p>
              </div>
            </div>
          )}

          {/* =====================================
              MAIN INPUT CONTAINER
          ====================================== */}

          <div
            className={`w-full overflow-visible rounded-[28px]
              shadow-[0_2px_12px_rgba(0,0,0,0.035)]
              transition-colors duration-200 ${
              isDark
                ? "bg-[#151225] shadow-black/20 ring-1 ring-[#302844]"
                : "bg-[#F1EDFA] shadow-[#191329]/[0.04] ring-1 ring-[#E8E2F0]"
            }`}
          >

            {/* ATTACHMENT PREVIEWS */}

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5 sm:gap-2 sm:px-4 sm:pt-4">
                {attachments.map((file, index) => {
                  const Icon = getFileIcon(file);

                  return (
                    <div
                      key={`${file.name}-${file.lastModified}-${file.size}`}
                      className={`group flex max-w-[min(220px,100%)] items-center
                        gap-1.5 rounded-xl px-2.5 py-1.5 sm:gap-2 sm:px-3 sm:py-2 ${
                        isDark
                          ? "bg-white/[0.07]"
                          : "bg-white/80"
                      }`}
                    >
                      {file.type.startsWith("image/") ? (
                        <div className="size-7 shrink-0 overflow-hidden rounded-lg bg-black/5 sm:size-8">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={
                              imagePreviews.find(
                                (preview) => preview.file === file
                              )?.url
                            }
                            alt={`Preview of ${file.name}`}
                            className="size-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className={`flex size-7 shrink-0 items-center justify-center rounded-lg sm:size-8 ${
                          isDark
                            ? "bg-white/[0.09] text-[#C4B5FD]"
                            : "bg-[#F1EDFA] text-[#7C3AED]"
                        }`}>
                          <Icon size={16} />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-xs font-medium ${isDark ? "text-[#F5F3FF]" : "text-[#191329]"}`}>
                          {file.name}
                        </p>

                        <p className={`text-[10px] ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                          {formatFileSize(file.size)}
                        </p>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() =>
                          removeAttachment(index)
                        }
                        className={`flex size-5 shrink-0 items-center sm:size-6
                          justify-center rounded-full transition-colors ${
                          isDark
                            ? "text-[#AAA3BB] hover:bg-white/10 hover:text-white"
                            : "text-[#706B80] hover:bg-[#E8E2F0] hover:text-[#191329]"
                        }`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* INPUT ROW */}

            <div className="flex items-end gap-1.5 px-2 py-2 sm:gap-2 sm:px-4 sm:py-3">

              {/* PLUS / ATTACHMENT BUTTON */}

              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                disabled={
                  busy ||
                  attachments.length >= maxAttachments
                }
                aria-label="Add attachment"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className={`flex size-9 shrink-0 items-center sm:size-10
                  justify-center rounded-full transition-all duration-200
                  active:scale-95 disabled:cursor-not-allowed
                  disabled:opacity-40 ${
                  isDark
                    ? "text-[#C4B5FD] hover:bg-white/[0.09]"
                    : "text-[#7C3AED] hover:bg-[#E8E2F0]"
                }`}
              >
                <Plus
                  size={21}
                  strokeWidth={1.9}
                  className={`transition-transform duration-200 ${
                    menuOpen ? "rotate-45" : ""
                  }`}
                />
              </button>

              <div className="relative min-w-0 flex-1">
                {!content && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-1 top-2 truncate text-sm leading-5 sm:top-[9px] sm:text-[15px] sm:leading-[22px] ${
                      isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                    }`}
                  >
                    {placeholder}
                  </span>
                )}
                <div
                  ref={editorRef}
                  contentEditable={!busy}
                  suppressContentEditableWarning
                  role="textbox"
                  aria-label="Write a message"
                  aria-multiline="true"
                  aria-disabled={busy}
                  onInput={() => handleContentChange()}
                  onBlur={handleEditorBlur}
                  onKeyUp={readEditorContent}
                  onMouseUp={readEditorContent}
                  onTouchEnd={readEditorContent}
                  className={`max-h-[200px] min-h-[36px] min-w-0 overflow-y-auto
                    border-0 bg-transparent px-1 py-2 text-sm leading-5 outline-none focus:outline-none
                    focus:ring-0 ${
                    busy ? "cursor-not-allowed opacity-60" : ""
                  } ${isDark ? "text-[#F5F3FF]" : "text-[#191329]"}`}
                  style={{
                    textAlign: textAlignment,
                    scrollbarWidth: "none",
                    msOverflowStyle: "none",
                  }}
                />
              </div>

              {/* SEND BUTTON */}

              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!canSend || busy}
                aria-label="Send message"
                title="Send message"
                className={`flex size-9 shrink-0 items-center sm:size-10
                  justify-center rounded-full text-white
                  transition-all duration-200 hover:scale-105
                  active:scale-95 disabled:cursor-not-allowed
                  disabled:hover:scale-100 ${
                  isDark
                    ? "bg-[#8B5CF6] hover:bg-[#A78BFA] disabled:bg-white/[0.12] disabled:text-[#AAA3BB]"
                    : "bg-[#7C3AED] hover:bg-[#6D28D9] disabled:bg-[#E8E2F0] disabled:text-[#706B80]"
                }`}
              >
                {busy && (isSending || submitting) ? (
                  <LoaderCircle
                    size={18}
                    className="animate-spin"
                  />
                ) : (
                  <Send
                    size={19}
                    strokeWidth={2.2}
                  />
                )}
              </button>

            </div>
          </div>

          {/* =====================================
              HIDDEN FILE INPUTS
          ====================================== */}

          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={handleFilesSelected}
          />

          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            hidden
            onChange={handleFilesSelected}
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={handleFilesSelected}
          />

          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            multiple
            hidden
            onChange={handleFilesSelected}
          />

        </div>

        {/* KEYBOARD HINT */}

      </div>
    </div>
  );
}
