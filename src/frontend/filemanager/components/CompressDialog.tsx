import React, { useState, useEffect } from "react";
import {
  Input,
  Label,
  InlineView,
  FormFooter,
} from "@termix-ssh/plugin-sdk/ui";
import { Package } from "lucide-react";
import { useTranslation } from "@termix-ssh/plugin-sdk/frontend";

interface CompressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileNames: string[];
  onCompress: (archiveName: string) => void;
}

export function CompressDialog({
  open,
  onOpenChange,
  fileNames,
  onCompress,
}: CompressDialogProps) {
  const { t } = useTranslation();
  const [archiveName, setArchiveName] = useState("");
  const [format, setFormat] = useState("tar.gz");

  useEffect(() => {
    if (open && fileNames.length > 0) {
      if (fileNames.length === 1) {
        const baseName = fileNames[0].replace(/\.[^/.]+$/, "");
        setArchiveName(baseName);
      } else {
        setArchiveName("archive");
      }
    }
  }, [open, fileNames]);

  const handleCompress = () => {
    if (!archiveName.trim()) return;

    let finalName = archiveName.trim();
    const baseName = finalName.replace(/\.(?:tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz|tar|zip|7z)$/i, "");
    const extensions: Record<string, string> = {
      "tar.gz": ".tar.gz",
      "tar.bz2": ".tar.bz2",
      "tar.xz": ".tar.xz",
      tar: ".tar",
    };
    finalName = `${baseName}${extensions[format]}`;

    onCompress(finalName);
    onOpenChange(false);
  };

  return (
    <InlineView
      open={open}
      onOpenChange={onOpenChange}
      icon={<Package className="size-4" />}
      title={t("fileManager.compressFiles")}
      footer={
        <FormFooter
          onCancel={() => onOpenChange(false)}
          onSave={() => void handleCompress()}
          saveLabel={t("fileManager.compress")}
          disabled={!archiveName.trim()}
        />
      }
    >
      <p className="text-xs text-muted-foreground">
        {t("fileManager.compressFilesDesc", { count: fileNames.length })}
      </p>
      <div className="py-4 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label
            className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
            htmlFor="archiveName"
          >
            {t("fileManager.archiveName")}
          </Label>
          <Input
            id="archiveName"
            value={archiveName}
            onChange={(e) => setArchiveName(e.target.value)}
            placeholder={t("fileManager.enterArchiveName")}
            className="rounded-none bg-muted/50 border-border text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCompress();
              }
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            {t("fileManager.compressionFormat")}
          </Label>
          <div className="grid grid-cols-2 gap-1">
            {(["tar.gz", "tar.bz2", "tar.xz", "tar"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`py-2 text-xs font-bold uppercase tracking-widest border transition-colors ${
                  format === f
                    ? "border-accent-brand/40 bg-accent-brand/10 text-accent-brand"
                    : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                .{f}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-none bg-muted/10 border border-border p-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">
            {t("fileManager.selectedFiles")}:
          </p>
          <ul className="text-xs space-y-1">
            {fileNames.slice(0, 5).map((name, index) => (
              <li key={index} className="truncate text-foreground font-medium">
                {name}
              </li>
            ))}
            {fileNames.length > 5 && (
              <li className="text-muted-foreground">
                {t("fileManager.andMoreFiles", {
                  count: fileNames.length - 5,
                })}
              </li>
            )}
          </ul>
        </div>
      </div>
    </InlineView>
  );
}
