"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  GetSettings,
  UpdateSettings,
  ResetSettings,
} from "@/bindings/vaivarrer-desktop/backend/config/service";
import { UserSettings } from "@/bindings/vaivarrer-desktop/backend/config/models";

const RESERVED_KEYS = new Set([
  "ESCAPE",
  "W",
  "A",
  "S",
  "D",
  "SHIFT",
  "CONTROL",
  "ALT",
  "TAB",
  "ENTER",
]);

export function PreferencesPopover() {
  const [open, setOpen] = useState(false);
  const [cameraSensitivity, setCameraSensitivity] = useState<"slow" | "normal" | "fast">("normal");
  const [pauseOnAltTab, setPauseOnAltTab] = useState(true);
  const [emergencyKey, setEmergencyKey] = useState("Q");
  const [isRecordingKey, setIsRecordingKey] = useState(false);

  // Sistema de Metas & Notificações
  const [goalType, setGoalType] = useState<"complete" | "stop_at_one" | "count" | "remaining">("complete");
  const [goalValue, setGoalValue] = useState<number>(0);
  const [goalAction, setGoalAction] = useState<"close_game" | "f8_quit" | "shutdown_pc" | "suspend_pc" | "lock_windows" | "stop_agent">("close_game");
  const [notifyDiscord, setNotifyDiscord] = useState<boolean>(true);

  // Carregar definições guardadas
  const loadPreferences = async () => {
    try {
      const s = await GetSettings();
      if (s) {
        setCameraSensitivity(s.cameraSensitivity || "normal");
        setPauseOnAltTab(s.pauseOnAltTab ?? true);
        setEmergencyKey(s.emergencyKey || "Q");
        setGoalType(s.goalType || "complete");
        setGoalValue(s.goalValue ?? 0);
        setGoalAction(s.goalAction || "close_game");
        setNotifyDiscord(s.notifyDiscord ?? true);
      }
    } catch {
      // Ignorar fallback
    }
  };

  useEffect(() => {
    if (open) {
      void loadPreferences();
      setIsRecordingKey(false);
    }
  }, [open]);

  // Guardar automaticamente qualquer alteração
  const saveChange = (
    newSens: "slow" | "normal" | "fast",
    newPause: boolean,
    newKey: string,
    newGoalType: "complete" | "stop_at_one" | "count" | "remaining" = goalType,
    newGoalVal: number = goalValue,
    newGoalAct: "close_game" | "f8_quit" | "shutdown_pc" | "suspend_pc" | "lock_windows" | "stop_agent" = goalAction,
    newNotify: boolean = notifyDiscord,
  ) => {
    const settings = new UserSettings({
      cameraSensitivity: newSens,
      pauseOnAltTab: newPause,
      emergencyKey: newKey || "Q",
      goalType: newGoalType,
      goalValue: newGoalVal,
      goalAction: newGoalAct,
      notifyDiscord: newNotify,
    });
    void UpdateSettings(settings).catch(() => {});
  };

  const handleSensitivityChange = (val: "slow" | "normal" | "fast") => {
    setCameraSensitivity(val);
    saveChange(val, pauseOnAltTab, emergencyKey);
  };

  const handlePauseChange = (val: boolean) => {
    setPauseOnAltTab(val);
    saveChange(cameraSensitivity, val, emergencyKey);
  };

  const handleGoalTypeChange = (val: "complete" | "stop_at_one" | "count" | "remaining") => {
    setGoalType(val);
    saveChange(cameraSensitivity, pauseOnAltTab, emergencyKey, val, goalValue, goalAction, notifyDiscord);
  };

  const handleGoalValueChange = (val: number) => {
    setGoalValue(val);
    saveChange(cameraSensitivity, pauseOnAltTab, emergencyKey, goalType, val, goalAction, notifyDiscord);
  };

  const handleGoalActionChange = (val: "close_game" | "f8_quit" | "shutdown_pc" | "suspend_pc" | "lock_windows" | "stop_agent") => {
    setGoalAction(val);
    saveChange(cameraSensitivity, pauseOnAltTab, emergencyKey, goalType, goalValue, val, notifyDiscord);
  };

  const handleNotifyDiscordChange = (val: boolean) => {
    setNotifyDiscord(val);
    saveChange(cameraSensitivity, pauseOnAltTab, emergencyKey, goalType, goalValue, goalAction, val);
  };

  const handleReset = async () => {
    try {
      const s = await ResetSettings();
      setCameraSensitivity(s?.cameraSensitivity || "normal");
      setPauseOnAltTab(s?.pauseOnAltTab ?? true);
      setEmergencyKey(s?.emergencyKey || "Q");
      setGoalType(s?.goalType || "complete");
      setGoalValue(s?.goalValue ?? 0);
      setGoalAction(s?.goalAction || "close_game");
      setNotifyDiscord(s?.notifyDiscord ?? true);
      setIsRecordingKey(false);
      toast.info("Predefinições restauradas");
    } catch {
      toast.error("Falha ao restaurar");
    }
  };

  // Gravação de tecla interativa
  useEffect(() => {
    if (!isRecordingKey) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rawKey = e.key.toUpperCase();

      if (rawKey === "ESCAPE") {
        setIsRecordingKey(false);
        return;
      }

      if (RESERVED_KEYS.has(rawKey)) {
        toast.warning("Tecla reservada", {
          description: "W, A, S, D, Shift, Alt e Ctrl são usadas para andar no jogo.",
        });
        setIsRecordingKey(false);
        return;
      }

      let finalKey = rawKey;
      if (e.code.startsWith("Key")) {
        finalKey = e.code.replace("Key", "");
      } else if (e.code.startsWith("Digit")) {
        finalKey = e.code.replace("Digit", "");
      }

      setEmergencyKey(finalKey);
      setIsRecordingKey(false);
      saveChange(cameraSensitivity, pauseOnAltTab, finalKey);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isRecordingKey, cameraSensitivity, pauseOnAltTab, goalType, goalValue, goalAction, notifyDiscord]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "size-11 flex items-center justify-center rounded-xl border border-border/70 bg-background/50 hover:bg-muted/40 hover:border-border transition-colors cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
            open && "border-border bg-muted/40",
          )}
          title="Preferências & Metas"
        >
          <SlidersHorizontal className="size-4 text-muted-foreground" />
          <span className="sr-only">Preferências & Metas</span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-3.5 rounded-xl border border-border bg-card shadow-lg select-none space-y-3.5 max-h-[85vh] overflow-y-auto"
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between pb-1 border-b border-border/50">
          <span className="text-xs font-semibold text-foreground">
            Preferências & Metas
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer p-0.5 rounded"
            title="Repor predefinições"
          >
            <RotateCcw className="size-2.5" />
            <span>Repor</span>
          </button>
        </div>

        {/* 1. Sensibilidade */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-foreground">
            Sensibilidade da Câmara
          </span>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-muted/50 border border-border/50">
            {(
              [
                { id: "slow", label: "Lenta" },
                { id: "normal", label: "Normal" },
                { id: "fast", label: "Rápida" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSensitivityChange(opt.id)}
                className={cn(
                  "py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer text-center",
                  cameraSensitivity === opt.id
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Pausa no Alt-Tab */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-foreground leading-tight">
              Pausar no Alt-Tab
            </span>
            <span className="text-[9px] text-muted-foreground leading-tight">
              Suspende ações e toca aviso sonoro
            </span>
          </div>
          <Switch
            checked={pauseOnAltTab}
            onCheckedChange={handlePauseChange}
            className="shrink-0 cursor-pointer scale-90"
          />
        </div>

        {/* 3. Tecla de Paragem */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-foreground leading-tight">
              Tecla de Paragem
            </span>
            <span className="text-[9px] text-muted-foreground leading-tight">
              Parar agente dentro do jogo
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsRecordingKey(true)}
            className={cn(
              "min-w-8 h-6 px-2 rounded-md border text-[11px] font-mono font-bold transition-all cursor-pointer flex items-center justify-center",
              isRecordingKey
                ? "border-primary bg-primary/10 text-primary animate-pulse"
                : "border-border bg-background hover:bg-muted/50 text-foreground",
            )}
            title="Clica para trocar tecla"
          >
            {isRecordingKey ? "..." : emergencyKey}
          </button>
        </div>

        {/* Divisor Metas */}
        <div className="pt-1 border-t border-border/50">
          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
            Sistema de Metas (OCR)
          </span>
        </div>

        {/* 4. Tipo de Meta */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-foreground">
            Condição de Paragem
          </span>
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-muted/50 border border-border/50">
            {(
              [
                { id: "complete", label: "Completar", desc: "Até ao fim" },
                { id: "stop_at_one", label: "Parar em 1", desc: "Anti-teleport" },
                { id: "count", label: "Quantidade", desc: "Alvo fixo" },
                { id: "remaining", label: "Restantes", desc: "Limite mínimo" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleGoalTypeChange(opt.id)}
                className={cn(
                  "py-1.5 px-2 text-left rounded-md transition-all cursor-pointer flex flex-col",
                  goalType === opt.id
                    ? "bg-background text-foreground shadow-xs border border-border/40 font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="text-[11px] leading-tight">{opt.label}</span>
                <span className="text-[9px] text-muted-foreground leading-tight font-normal">{opt.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 5. Valor da Meta (condicional para count e remaining) */}
        {(goalType === "count" || goalType === "remaining") && (
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground">
              {goalType === "count" ? "Quantidade alvo a apanhar:" : "Parar quando restarem:"}
            </label>
            <Input
              type="number"
              min={1}
              value={goalValue || ""}
              onChange={(e) => handleGoalValueChange(parseInt(e.target.value, 10) || 0)}
              placeholder={goalType === "count" ? "Ex: 50" : "Ex: 5"}
              className="h-8 text-xs bg-muted/30 border-border/50"
            />
          </div>
        )}

        {/* 6. Ação ao Atingir Meta */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-foreground">
            Ação ao Atingir Meta
          </span>
          <Select
            value={goalAction}
            onValueChange={(val: any) => handleGoalActionChange(val)}
          >
            <SelectTrigger className="w-full h-8 text-xs bg-muted/40 border-border/50">
              <SelectValue placeholder="Selecionar ação" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="close_game" className="text-xs">Fechar FiveM (Taskkill)</SelectItem>
              <SelectItem value="f8_quit" className="text-xs">Sair via Consola (F8 quit)</SelectItem>
              <SelectItem value="shutdown_pc" className="text-xs">Desligar Computador</SelectItem>
              <SelectItem value="suspend_pc" className="text-xs">Suspender Computador</SelectItem>
              <SelectItem value="lock_windows" className="text-xs">Bloquear Windows</SelectItem>
              <SelectItem value="stop_agent" className="text-xs">Parar Agente (Manter Jogo)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* 7. Notificação Discord com Printscreen 1:1 */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-foreground leading-tight">
              Printscreen no Discord
            </span>
            <span className="text-[9px] text-muted-foreground leading-tight">
              Envia print 1:1 e resumo por DM
            </span>
          </div>
          <Switch
            checked={notifyDiscord}
            onCheckedChange={handleNotifyDiscordChange}
            className="shrink-0 cursor-pointer scale-90"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
