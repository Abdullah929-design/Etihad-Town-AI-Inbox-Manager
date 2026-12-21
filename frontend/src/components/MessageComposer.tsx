"use client";

import React, { useRef, useState } from "react";
import { Mic, Paperclip, Square, X } from "lucide-react";

interface MessageComposerProps {
  onIngest: (formData: FormData) => Promise<void>;
  isSubmitting: boolean;
}

export function MessageComposer({ onIngest, isSubmitting }: MessageComposerProps) {
  const [channel, setChannel] = useState<string>("whatsapp");
  const [senderName, setSenderName] = useState<string>("");
  const [rawText, setRawText] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const recordedFile = new File([blob], `voice_note_${Date.now()}.webm`, {
          type: "audio/webm",
        });
        setFile(recordedFile);
        setChannel("voice_note");
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      alert("Microphone access denied or unavailable. You can still upload an audio file.");
    }
  };

  const handleStopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() && !file) return;

    const fd = new FormData();
    fd.append("channel", channel);
    if (senderName.trim()) fd.append("sender_name", senderName.trim());
    if (rawText.trim()) fd.append("raw_text", rawText.trim());
    if (file) fd.append("file", file);

    await onIngest(fd);
    setRawText("");
    setSenderName("");
    setFile(null);
  };

  return (
    <div className="border-b border-[#E5E7EB] bg-white px-5 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0B1D35]">
          New Message
        </h2>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value)}
          className="h-8 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#0B1D35] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
        >
          <option value="whatsapp">WhatsApp</option>
          <option value="voice_note">Voice Note</option>
          <option value="receipt_image">Receipt / Slip</option>
          <option value="bank_sms">Bank SMS</option>
          <option value="email">Email</option>
        </select>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <input
          type="text"
          value={senderName}
          onChange={(e) => setSenderName(e.target.value)}
          placeholder="Sender (optional, e.g. Rehmat Estate - Imran)"
          className="h-9 w-full rounded-md border border-[#D8DCE2] bg-white px-3 text-xs text-[#0B1D35] placeholder:text-[#8A94A0] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
        />

        <textarea
          rows={3}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste WhatsApp message, bank SMS, email, or attach a voice note or receipt..."
          className="w-full resize-none rounded-md border border-[#D8DCE2] bg-white px-3 py-2 text-[13px] leading-relaxed text-[#0B1D35] placeholder:text-[#8A94A0] transition focus:border-[#16427C] focus:outline-none focus:ring-2 focus:ring-[#16427C]/15"
        />

        {file && (
          <div className="flex items-center justify-between rounded-md border border-[#E5E7EB] bg-[#F7F7F5] px-3 py-1.5 text-xs text-[#0B1D35]">
            <span className="truncate font-medium">
              {file.name}{" "}
              <span className="font-mono tabular-nums text-[#5C6672]">
                ({Math.round(file.size / 1024)} KB)
              </span>
            </span>
            <button
              type="button"
              onClick={() => setFile(null)}
              className="ml-2 text-[#5C6672] hover:text-[#0B1D35]"
              aria-label="Remove attachment"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,image/*"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0] || null;
                setFile(picked);
                if (picked?.type.startsWith("audio/")) setChannel("voice_note");
                if (picked?.type.startsWith("image/")) setChannel("receipt_image");
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
            >
              <Paperclip className="h-3.5 w-3.5" />
              Attach
            </button>

            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D8DCE2] bg-white px-2.5 text-xs font-medium text-[#5C6672] transition hover:bg-[#F7F7F5] hover:text-[#0B1D35]"
              >
                <Mic className="h-3.5 w-3.5" />
                Record
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 text-xs font-medium text-rose-700"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || (!rawText.trim() && !file)}
            className="inline-flex h-8 items-center rounded-md bg-[#16427C] px-3.5 text-xs font-medium text-white transition hover:bg-[#10325E] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Sending..." : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
