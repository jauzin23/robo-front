"use client";

import * as React from "react";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CameraIcon, DownloadIcon, ClockIcon, MonitorIcon, CheckIcon } from "lucide-react";
import { toast } from "sonner";

export interface ScreenshotData {
  screenshot_b64: string;
  width?: number;
  height?: number;
  duration_ms?: number;
  timestamp?: string;
  windowTitle?: string;
}

interface SessionScreenshotDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  data: ScreenshotData | null;
  sessionId?: string;
}

export function SessionScreenshotDialog({
  isOpen,
  onOpenChange,
  data,
  sessionId,
}: SessionScreenshotDialogProps) {
  const [downloaded, setDownloaded] = React.useState(false);

  if (!data) return null;

  const imageSrc = data.screenshot_b64.startsWith("data:")
    ? data.screenshot_b64
    : `data:image/jpeg;base64,${data.screenshot_b64}`;

  const handleDownload = () => {
    try {
      const link = document.createElement("a");
      link.href = imageSrc;
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      link.download = `screenshot_${sessionId || "user"}_${ts}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setDownloaded(true);
      toast.success("Captura de ecrã descarregada.");
      setTimeout(() => setDownloaded(false), 2500);
    } catch {
      toast.error("Falha ao descarregar imagem.");
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      className="max-w-4xl p-0 overflow-hidden"
    >
      <div className="p-6 pb-3">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-foreground text-base">
              <CameraIcon className="size-4.5 text-primary" />
              <span>Captura de Ecrã do Utilizador</span>
            </DialogTitle>

            <div className="flex items-center gap-1.5 flex-wrap">
              {data.width && data.height && (
                <Badge variant="outline" className="text-[11px] gap-1 font-mono">
                  <MonitorIcon className="size-3 text-muted-foreground" />
                  {data.width}x{data.height}
                </Badge>
              )}
              {typeof data.duration_ms === "number" && (
                <Badge variant="outline" className="text-[11px] gap-1 font-mono">
                  <ClockIcon className="size-3 text-muted-foreground" />
                  {data.duration_ms}ms
                </Badge>
              )}
              {data.windowTitle && (
                <Badge variant="secondary" className="text-[11px]">
                  {data.windowTitle}
                </Badge>
              )}
            </div>
          </div>
          <DialogDescription className="text-xs text-muted-foreground mt-1">
            Capturado diretamente pelo motor do jogo em tempo real.
          </DialogDescription>
        </DialogHeader>
      </div>

      <div className="px-6 py-2">
        <div className="relative rounded-lg overflow-hidden border border-border/60 bg-black/40 flex items-center justify-center max-h-[65vh]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageSrc}
            alt="Captura de ecrã da sessão do utilizador"
            className="w-full h-auto max-h-[65vh] object-contain select-none"
          />
        </div>
      </div>

      <div className="p-6 pt-3">
        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
          <Button
            variant="outline"
            size="sm"
            onPress={handleDownload}
            className="gap-1.5 text-xs rounded-lg cursor-pointer"
          >
            {downloaded ? (
              <>
                <CheckIcon className="size-3.5 text-emerald-500" />
                <span>Descarregado</span>
              </>
            ) : (
              <>
                <DownloadIcon className="size-3.5" />
                <span>Descarregar Imagem</span>
              </>
            )}
          </Button>

          <Button
            variant="default"
            size="sm"
            onPress={() => onOpenChange(false)}
            className="text-xs rounded-lg cursor-pointer"
          >
            Fechar
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
