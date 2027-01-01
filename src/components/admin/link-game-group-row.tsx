'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Link2, Loader2, Search } from 'lucide-react';
import { GameNameField } from '@/components/shared/game-name-field';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  autoLinkGameGroupAction,
  linkGameGroupToIgdbAction,
} from '@/app/admin/games/actions';

interface LinkGameGroupRowProps {
  gameName: string;
  plateCount: number;
  platforms: string[];
  latestLabel: string;
}

type Busy = 'auto' | 'manual' | null;

export function LinkGameGroupRow({
  gameName,
  plateCount,
  platforms,
  latestLabel,
}: LinkGameGroupRowProps) {
  const router = useRouter();
  const { toast } = useToast();
  const inputId = useId();
  const [busy, setBusy] = useState<Busy>(null);
  const [showManual, setShowManual] = useState(false);
  const [pick, setPick] = useState<{
    name: string;
    gameId: number | null;
    igdbId: number | null;
  }>({ name: gameName, gameId: null, igdbId: null });

  async function runAuto() {
    setBusy('auto');
    try {
      const result = await autoLinkGameGroupAction(gameName);
      if (result.success) {
        toast({
          title: 'Linked to IGDB',
          description: `${result.linkedPlates} ${result.linkedPlates === 1 ? 'plate' : 'plates'} linked to “${gameName}”.`,
        });
        router.refresh();
      } else {
        toast({
          title: 'Could not auto-link',
          description: result.error,
          variant: 'destructive',
        });
      }
    } catch {
      toast({
        title: 'Could not auto-link',
        description: 'The action failed. Check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  }

  async function runManual() {
    if (pick.igdbId === null) return;
    setBusy('manual');
    try {
      const result = await linkGameGroupToIgdbAction(gameName, pick.igdbId);
      if (result.success) {
        toast({
          title: 'Linked to IGDB',
          description: `${result.linkedPlates} ${result.linkedPlates === 1 ? 'plate' : 'plates'} linked to “${pick.name}”.`,
        });
        setShowManual(false);
        router.refresh();
      } else {
        toast({
          title: 'Could not link game',
          description: result.error,
          variant: 'destructive',
        });
      }
    } catch {
      toast({
        title: 'Could not link game',
        description: 'The action failed. Check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  }

  const manualDisabled = busy !== null || pick.igdbId === null;

  return (
    <li className="panel-solid rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{gameName}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {plateCount} {plateCount === 1 ? 'plate' : 'plates'} ·{' '}
            {platforms.join(', ') || 'unknown platform'} · {latestLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={runAuto}
            disabled={busy !== null}
          >
            {busy === 'auto' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Link2 className="h-4 w-4" aria-hidden />
            )}
            Auto-link
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowManual((open) => !open)}
            disabled={busy !== null}
            aria-expanded={showManual}
            aria-controls={`${inputId}-manual`}
          >
            <Search className="h-4 w-4" aria-hidden />
            Pick manually
          </Button>
        </div>
      </div>

      {showManual ? (
        <div id={`${inputId}-manual`} className="mt-4 space-y-3 border-t border-border/60 pt-4">
          <label htmlFor={inputId} className="text-xs font-medium text-muted-foreground">
            Search IGDB and pick the right game
          </label>
          <GameNameField
            id={inputId}
            value={pick.name}
            gameId={pick.gameId}
            igdbId={pick.igdbId}
            onChange={setPick}
            disabled={busy !== null}
            placeholder={gameName}
          />
          {pick.gameId !== null ? (
            <p className="text-xs text-muted-foreground">
              RAWG results are ignored here: pick a result listed as IGDB.
            </p>
          ) : null}
          <Button
            type="button"
            size="sm"
            onClick={runManual}
            disabled={manualDisabled}
          >
            {busy === 'manual' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            Link all plates to {pick.igdbId !== null ? `“${pick.name}”` : 'the picked game'}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
