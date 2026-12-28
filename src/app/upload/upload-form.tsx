'use client';

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import * as z from "zod"
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { CalendarIcon, UploadCloud, ImagePlus, ShieldCheck, AlertTriangle, CheckCircle2, PartyPopper, Rocket, MailWarning } from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { format } from "date-fns"
import { Switch } from "@/components/ui/switch"
import { useToast } from "@/hooks/use-toast"
import { useState, useEffect, useRef } from "react"
import Image from "next/image"
import imageCompression from "browser-image-compression"
import {
  uploadPlatinum,
  getUploadQuota,
  getPlatinumModerationStatus,
} from "@/app/actions"
import { pixelateImage } from "@/lib/pixelate-client"
import { platinumMetaSchema, watermarkPositionSchema } from "@/lib/schemas"
import { WATERMARK_POSITIONS, type WatermarkPosition } from "@/lib/watermark-position"
import { ResendVerificationButton } from "@/components/settings/resend-verification-button"
import { GameNameField } from "@/components/shared/game-name-field"
import { firePlatinumPublishedConfetti } from "@/lib/celebrate"
import { ShareButton } from "@/components/shared/share-button"

const uploadFormSchema = platinumMetaSchema.extend({
  screenshot: z.custom<FileList>((files) => files instanceof FileList, {
    message: 'Image is required.',
  })
    .refine((files) => {
      const size = files[0]?.size;
      return size !== undefined && size <= 4 * 1024 * 1024;
    }, 'Max file size is 4MB.')
    .refine((files) => {
      const type = files[0]?.type;
      return type !== undefined && ["image/jpeg", "image/png", "image/webp"].includes(type);
    }, '.jpg, .png and .webp files are accepted.'),
  watermarkPosition: watermarkPositionSchema,
  agreedToRules: z
    .boolean()
    .refine((value) => value, 'You must accept the content rules to upload.'),
})

const WATERMARK_POSITION_LABELS: Record<WatermarkPosition, string> = {
  'top-left': 'Top left',
  'top-right': 'Top right',
  'bottom-left': 'Bottom left',
  'bottom-right': 'Bottom right',
}

const WATERMARK_POSITION_DOT: Record<WatermarkPosition, string> = {
  'top-left': 'left-1 top-1',
  'top-right': 'right-1 top-1',
  'bottom-left': 'left-1 bottom-1',
  'bottom-right': 'right-1 bottom-1',
}

type UploadFormInputValues = z.input<typeof uploadFormSchema>
type UploadFormValues = z.output<typeof uploadFormSchema>

type UploadStage = 'idle' | 'compressing' | 'uploading'

type SubmittedStatus = 'UNDER_REVIEW' | 'PUBLISHED' | 'HIDDEN';

interface SubmittedPlate {
  id: string;
  title: string;
  gameName: string;
  /** Local data URL of the original, revealed once the screener publishes it. */
  preview: string | null;
  /**
   * The plate is created as UNDER_REVIEW; the screener flips it to PUBLISHED
   * (or HIDDEN when the bytes are on the disallowed list) within seconds.
   */
  status: SubmittedStatus;
}

/** How long the success screen keeps asking the screener for a verdict. */
const POLL_BUDGET_MS = 90_000;

/** Fast while a verdict is likely imminent, then back off. */
function pollDelay(elapsedMs: number) {
  if (elapsedMs < 15_000) return 1_000;
  if (elapsedMs < 30_000) return 2_000;
  if (elapsedMs < 60_000) return 4_000;
  return 8_000;
}

export function UploadForm({ emailVerified }: { emailVerified: boolean }) {
  const { toast } = useToast()
  const [preview, setPreview] = useState<string | null>(null);
  const [pixelPreview, setPixelPreview] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedPlate | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [compressPct, setCompressPct] = useState(0);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [quota, setQuota] = useState<Awaited<ReturnType<typeof getUploadQuota>>>(null);
  const [gameId, setGameId] = useState<number | null>(null);
  const [igdbId, setIgdbId] = useState<number | null>(null);
  const [pollExhausted, setPollExhausted] = useState(false);
  // Survives effect re-runs (HMR, StrictMode): the poll budget belongs to the
  // plate, not to the mount that happens to be watching it.
  const pollBudgetRef = useRef<{
    id: string;
    startedAt: number;
    deadline: number;
  } | null>(null);
  // The timer and the visibilitychange probe can overlap when the screener
  // settles the plate; the confetti/toast pair must only fire once per plate.
  const announcedRef = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    getUploadQuota().then((q) => {
      if (alive) setQuota(q);
    });
    return () => {
      alive = false;
    };
  }, []);

  // A plate is created as UNDER_REVIEW and the screener settles it within a few
  // seconds, so poll it (owner-only action) and update the success screen in
  // place instead of making the uploader refresh to find out what happened.
  // The budget lives in a ref so hot reloads cannot restart it, and the cadence
  // starts fast (1s) then backs off to keep the server log and the DB quiet.
  useEffect(() => {
    if (!submitted || submitted.status !== 'UNDER_REVIEW' || pollExhausted) return;

    const plateId = submitted.id;
    const now = Date.now();
    const budget =
      pollBudgetRef.current?.id === plateId
        ? pollBudgetRef.current
        : { id: plateId, startedAt: now, deadline: now + POLL_BUDGET_MS };
    pollBudgetRef.current = budget;

    let alive = true;
    let timer: number | undefined;

    const check = async () => {
      try {
        const status = await getPlatinumModerationStatus(plateId);
        if (!alive || !status || status === 'UNDER_REVIEW') return;
        setSubmitted((current) =>
          current && current.id === plateId ? { ...current, status } : current,
        );
        if (status === 'PUBLISHED') {
          if (announcedRef.current === plateId) return;
          announcedRef.current = plateId;
          void firePlatinumPublishedConfetti();
          toast({
            title: 'It\u2019s on the wall!',
            description: `\u201c${submitted.title}\u201d is now public.`,
          });
        }
      } catch {
        // Network hiccup: the next tick tries again.
      }
    };

    const schedule = (delayMs: number) => {
      if (!alive) return;
      timer = window.setTimeout(async () => {
        if (!alive) return;
        // Background tabs throttle timers: skip the call and retry on return.
        if (document.visibilityState !== 'visible') {
          schedule(1_000);
          return;
        }
        if (Date.now() >= budget.deadline) {
          setPollExhausted(true);
          return;
        }
        await check();
        if (!alive || pollBudgetRef.current?.id !== plateId) return;
        schedule(pollDelay(Date.now() - budget.startedAt));
      }, delayMs);
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !alive) return;
      window.clearTimeout(timer);
      if (Date.now() >= budget.deadline) {
        setPollExhausted(true);
        return;
      }
      void check().then(() => {
        if (alive && pollBudgetRef.current?.id === plateId) {
          schedule(pollDelay(Date.now() - budget.startedAt));
        }
      });
    };

    document.addEventListener('visibilitychange', onVisibility);
    // Give the screener a beat before the first probe.
    schedule(pollDelay(0));

    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [submitted, pollExhausted, toast]);

  const restartScreeningPoll = () => {
    if (submitted) {
      const now = Date.now();
      pollBudgetRef.current = {
        id: submitted.id,
        startedAt: now,
        deadline: now + POLL_BUDGET_MS,
      };
    }
    setPollExhausted(false);
  };

  const form = useForm<UploadFormInputValues, unknown, UploadFormValues>({
    resolver: zodResolver(uploadFormSchema),
    // Validate as the user fills the form so the submit button can stay
    // disabled until every field, screenshot and rule checkbox is in.
    mode: 'onChange',
    defaultValues: {
      title: "",
      gameName: "",
      isSpoiler: false,
      comment: "",
      watermarkPosition: "bottom-right",
      agreedToRules: false,
    },
  })

  const { isValid } = form.formState

  const watchWatermarkPosition = useWatch({
    control: form.control,
    name: 'watermarkPosition',
  })

  function acceptFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    form.setValue('screenshot', files, { shouldValidate: true });
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    acceptFiles(e.dataTransfer.files);
  }

  const busy = stage !== 'idle';
  
  async function onSubmit(data: UploadFormValues) {
    const originalFile = data.screenshot[0];
    if (!originalFile) {
      toast({
        title: "Upload Failed",
        description: "A screenshot is required.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Compress in the browser to keep the request small (serverless-friendly).
      setStage('compressing');
      setCompressPct(0);
      const compressedFile = await imageCompression(originalFile, {
        maxSizeMB: 4,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
        onProgress: (progress) => setCompressPct(Math.round(progress)),
      });

      setStage('uploading');

      const formData = new FormData();
      formData.set("title", data.title);
      formData.set("gameName", data.gameName);
      if (igdbId !== null) {
        formData.set("igdbId", String(igdbId));
      } else if (gameId !== null) {
        formData.set("gameId", String(gameId));
      }
      formData.set("platform", data.platform);
      formData.set("platinumDate", data.platinumDate.toISOString());
      formData.set("isSpoiler", String(data.isSpoiler));
      if (data.comment) {
        formData.set("comment", data.comment);
      }
      formData.set("watermarkPosition", data.watermarkPosition);
      formData.set("screenshot", compressedFile, compressedFile.name);

      const result = await uploadPlatinum(formData);

      if (!result.success) {
        toast({
          title: "Upload Failed",
          description: result.error,
          variant: "destructive",
        });
        return;
      }

      const blocked = result.moderationStatus === 'HIDDEN';
      // Show the owner exactly what the gallery sees while the plate is not
      // public: the mosaic, not the screenshot.
      const mosaic = preview ? await pixelateImage(preview) : null;

      setPixelPreview(mosaic);
      setSubmitted({
        id: result.platinumId,
        title: data.title,
        gameName: data.gameName,
        preview,
        status: blocked ? 'HIDDEN' : 'UNDER_REVIEW',
      });
      form.reset();
      setGameId(null);
      setIgdbId(null);
      setPreview(null);

      toast({
        title: blocked ? "Screenshot not accepted" : "Checking your screenshot",
        description: blocked
          ? "That screenshot is on the disallowed list and was not published."
          : `“${data.title}” is going through the screener — it usually hits the wall in seconds.`,
        variant: blocked ? "destructive" : undefined,
      });
    } catch {
      toast({
        title: "Upload Failed",
        description: "An unexpected error occurred. Please try again.",
        variant: "destructive",
      });
    } finally {
      setStage('idle');
      setCompressPct(0);
    }
  }
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    acceptFiles(e.target.files);
  };
  
  const quotaBlocked = quota !== null && quota.remaining === 0;

  const submitLabel =
    stage === 'compressing' ? `Compressing\u2026 ${compressPct}%` :
    stage === 'uploading' ? 'Hanging it on the wall\u2026' :
    form.formState.isSubmitting ? 'Uploading\u2026' : 'Upload Platinum';

  if (submitted) {
    const hidden = submitted.status === 'HIDDEN';
    const published = submitted.status === 'PUBLISHED';
    // While the plate is not public the owner sees the mosaic the gallery is
    // showing; the moment the screener clears it, the real screenshot appears.
    const shownPreview = published ? (submitted.preview ?? pixelPreview) : pixelPreview;

    return (
      <div className="container max-w-2xl py-8 md:py-12">
        <Card>
          <CardContent className="space-y-5 p-6">
            <div className="flex items-center gap-3">
              {hidden ? (
                <AlertTriangle className="h-7 w-7 shrink-0 text-destructive" aria-hidden />
              ) : published ? (
                <PartyPopper className="h-7 w-7 shrink-0 text-live" aria-hidden />
              ) : (
                <CheckCircle2 className="h-7 w-7 shrink-0 text-live" aria-hidden />
              )}
              <div>
                <h2 className="text-xl font-bold font-headline">
                  {hidden
                    ? 'Screenshot not accepted'
                    : published
                      ? 'It\u2019s on the wall!'
                      : 'Checking your screenshot'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {hidden
                    ? 'This image is on the disallowed list, so it was taken down on arrival and never appears in the gallery.'
                    : published
                      ? 'The screener cleared it \u2014 your platinum is public and already in the gallery.'
                      : 'The screener usually clears plates in seconds. Stay on this page and it will update as soon as the plate is public.'}
                </p>
              </div>
            </div>

            {shownPreview && (
              <figure className="space-y-2">
                <div className="relative overflow-hidden rounded-lg border border-border">
                  <Image
                    src={shownPreview}
                    alt={
                      published
                        ? `Platinum screenshot for ${submitted.title}`
                        : `Pixelated preview of ${submitted.title}`
                    }
                    width={640}
                    height={360}
                    className="h-auto w-full"
                    unoptimized
                  />
                  <div
                    role="status"
                    className={cn(
                      'absolute inset-x-0 top-0 py-1 text-center text-[0.7rem] font-bold uppercase tracking-[0.22em]',
                      published
                        ? 'bg-[var(--live)] text-background'
                        : 'bg-destructive text-destructive-foreground',
                    )}
                  >
                    {hidden ? 'Hidden' : published ? 'Published' : 'Under review'}
                  </div>
                </div>
                <figcaption className="text-xs text-muted-foreground">
                  {published
                    ? 'Your platinum is live — this is the screenshot you uploaded; the gallery shows its watermarked version.'
                    : 'This is what everyone else sees while the plate is not public. Moderators see the full screenshot.'}
                </figcaption>
              </figure>
            )}

            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <Button asChild className="min-w-0 flex-1">
                <Link href={`/platinum/${submitted.id}`}>View your platinum</Link>
              </Button>
              {published && (
                <ShareButton
                  platinumId={submitted.id}
                  gameName={submitted.gameName}
                  voice="owner"
                  variant="secondary"
                  className="shrink-0 max-sm:w-full"
                />
              )}
            </div>
            {!published && (
              <Button
                type="button"
                variant="link"
                className="h-auto justify-start px-0 text-sm text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setSubmitted(null);
                  setPixelPreview(null);
                }}
              >
                Upload another
              </Button>
            )}

            {!hidden && !published && (
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground"
                role="status"
              >
                {pollExhausted ? (
                  <>
                    <span>
                      Still screening… this is taking longer than usual — your
                      plate stays in the review queue.
                    </span>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto px-0 text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      onClick={restartScreeningPoll}
                    >
                      Check again
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                    </span>
                    Waiting for the screener…
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container max-w-2xl py-8 md:py-12">
      {!emailVerified && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <MailWarning className="h-5 w-5 shrink-0 text-warning-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-foreground">
              Verify your email to upload
            </p>
            <p className="text-muted-foreground">
              We sent a confirmation link to your inbox. Check it (and spam) or
              resend it below.
            </p>
          </div>
          <ResendVerificationButton />
        </div>
      )}
       <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Upload a Platinum</CardTitle>
          <CardDescription>Showcase your latest achievement to the community.</CardDescription>
          {quota ? (
            quotaBlocked ? (
              <div
                className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
                aria-live="polite"
              >
                <Rocket className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="field-mark">{quota.plan}</span>
                <span className="font-semibold text-foreground">
                  You&apos;ve used all {quota.limit} uploads this month.
                </span>
                <Link
                  href="/pricing"
                  className="font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
                >
                  Upgrade for more uploads
                </Link>
              </div>
            ) : (
              <p className="pt-2 text-sm text-muted-foreground" aria-live="polite">
                <span className="field-mark mr-2">{quota.plan}</span>
                {quota.remaining === null ? (
                  <>Unlimited uploads this month.</>
                ) : (
                  <>
                    <span className="tabular">{quota.used}</span> of{' '}
                    <span className="tabular">{quota.limit}</span> used{' '}
                    <span className="text-muted-foreground/60" aria-hidden>
                      ·
                    </span>{' '}
                    <span className="tabular font-semibold text-live">
                      {quota.remaining}
                    </span>{' '}
                    {quota.remaining === 1 ? 'upload' : 'uploads'} left this month.
                  </>
                )}
              </p>
            )
          ) : null}
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Platinum Title</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., Platinum #1 - Tomb Raider"
                        {...field}
                        disabled={busy}
                      />
                    </FormControl>
                    <FormDescription>
                      Your own headline for this plate, shown on the card and the
                      platinum page.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="gameName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Game Name</FormLabel>
                    <FormControl>
                      <GameNameField
                        value={field.value}
                        gameId={gameId}
                        igdbId={igdbId}
                        onChange={({ name, gameId: nextGameId, igdbId: nextIgdbId }) => {
                          field.onChange(name);
                          setGameId(nextGameId);
                          setIgdbId(nextIgdbId);
                        }}
                        name={field.name}
                        onBlur={field.onBlur}
                        disabled={busy}
                      />
                    </FormControl>
                    <FormDescription>
                      Pick the exact game from the list so your platinums can be
                      matched with other trophy hunters. You can still type it
                      manually if it is missing.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
               <FormField
                control={form.control}
                name="platform"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Platform</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a PlayStation console" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="PS5">PlayStation 5</SelectItem>
                        <SelectItem value="PS4">PlayStation 4</SelectItem>
                        <SelectItem value="PS3">PlayStation 3</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
               <FormField
                  control={form.control}
                  name="platinumDate"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Platinum Date</FormLabel>
                      <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant={"outline"}
                              className={cn(
                                "w-full pl-3 text-left font-normal",
                                !field.value && "text-muted-foreground"
                              )}
                            >
                              {field.value ? (
                                format(field.value, "PPP")
                              ) : (
                                <span>Pick a date</span>
                              )}
                              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={(date) => {
                              if (date) {
                                field.onChange(date);
                                setCalendarOpen(false);
                              }
                            }}
                            disabled={(date) =>
                              date > new Date() || date < new Date("2006-11-11") // PS3 launch
                            }
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="screenshot"
                  render={() => (
                    <FormItem>
                      <FormLabel>Screenshot</FormLabel>
                       <FormControl>
                        <div className="flex items-center justify-center w-full">
                            <label
                              htmlFor="dropzone-file"
                              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                              onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
                              onDragLeave={(e) => { e.preventDefault(); setDragActive(false); }}
                              onDrop={handleDrop}
                              className={cn(
                                "flex flex-col items-center justify-center w-full h-64 border-2 border-dashed rounded-lg cursor-pointer transition-colors duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                                dragActive
                                  ? "border-primary bg-primary/5"
                                  : "border-border hover:bg-muted/50",
                                {'h-auto': preview}
                              )}
                            >
                                {preview ? (
                                  <div className="relative w-full aspect-video">
                                    <Image src={preview} alt="Screenshot preview" fill className="object-contain rounded-lg p-2" />
                                    <p className="absolute bottom-2 left-1/2 -translate-x-1/2 text-xs text-muted-foreground bg-background/80 rounded-full px-3 py-1">
                                      Drop another file or click to replace
                                    </p>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                      <div className={cn("mb-4 rounded-full bg-muted p-4 transition-colors", dragActive && "bg-primary/15 text-primary")}>
                                        {dragActive ? <ImagePlus className="w-8 h-8" /> : <UploadCloud className="w-8 h-8 text-muted-foreground" />}
                                      </div>
                                      <p className="mb-2 text-sm text-muted-foreground"><span className="font-semibold text-primary">Click to upload</span> or drag and drop</p>
                                      <p className="text-xs text-muted-foreground">PNG, JPG or WEBP (MAX. 4MB)</p>
                                  </div>
                                )}
                                {/* sr-only (not hidden): display:none would take the
                                    picker out of the tab order. Focus lands on the
                                    input and the label lights up via focus-within. */}
                                <Input id="dropzone-file" type="file" className="sr-only" accept=".jpg,.png,.webp" onChange={handleFileChange} disabled={busy} />
                            </label>
                        </div> 
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

              <FormField
                control={form.control}
                name="comment"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Your Comment (Optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Tell us about your journey to this platinum..."
                        className="resize-none"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Share any thoughts, feelings, or tips about this achievement.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

               <FormField
                control={form.control}
                name="isSpoiler"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                    <div className="space-y-0.5">
                      <FormLabel className="text-base">
                        Spoiler Warning
                      </FormLabel>
                      <FormDescription>
                        Mark this if your screenshot contains story spoilers.
                      </FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={busy}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              <div className="space-y-4 rounded-lg border p-4">
                <div className="flex flex-row items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="watermark-locked" className="text-base">
                        Site watermark
                      </Label>
                      <span className="field-mark text-primary">{quota?.plan ?? 'Free'}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {quota && !quota.watermark ? (
                        <>{quota.plan} uploads go up clean — no watermark on your screenshots.</>
                      ) : (
                        <>
                          Free uploads carry a Platinum Showcase watermark.{' '}
                          <Link href="/pricing" className="text-primary underline underline-offset-4">
                            PRO and PLATINUM
                          </Link>{' '}
                          (coming soon) skip it.
                        </>
                      )}
                    </p>
                  </div>
                  <Checkbox
                    id="watermark-locked"
                    checked={quota?.watermark ?? true}
                    disabled
                    aria-label={`Site watermark (${(quota?.watermark ?? true) ? 'on' : 'off'} for your ${(quota?.plan ?? 'FREE').toLowerCase()} plan)`}
                  />
                </div>

                {quota?.watermark ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Watermark position</p>
                    <div
                      role="radiogroup"
                      aria-label="Watermark position"
                      className="grid grid-cols-2 gap-2"
                    >
                      {WATERMARK_POSITIONS.map((position) => {
                        const selected = watchWatermarkPosition === position
                        return (
                          <button
                            key={position}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() =>
                              form.setValue('watermarkPosition', position, { shouldValidate: true })
                            }
                            className={cn(
                              'flex items-center gap-3 rounded-md border p-2 text-left text-sm transition-colors',
                              selected
                                ? 'border-primary/60 bg-primary/5 text-foreground'
                                : 'border-input text-muted-foreground hover:bg-muted/50',
                            )}
                          >
                            <span className="relative block h-8 w-12 shrink-0 rounded-sm border border-border bg-muted/40">
                              <span
                                className={cn(
                                  'absolute h-2.5 w-6 rounded-full bg-primary',
                                  WATERMARK_POSITION_DOT[position],
                                )}
                              />
                            </span>
                            <span>{WATERMARK_POSITION_LABELS[position]}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </div>

              <FormField
                control={form.control}
                name="agreedToRules"
                render={({ field }) => (
                  <FormItem className="rounded-lg border border-destructive/40 bg-destructive/10 p-4">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                      <p className="text-sm text-muted-foreground">
                        Screenshots go through an automatic screener and a human review queue.
                        No sexual content, no graphic violence, no hate or advertising — only
                        real in-game platinum screenshots.
                      </p>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Checkbox
                        id="content-rules"
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        disabled={busy}
                      />
                      <Label htmlFor="content-rules" className="text-sm font-normal">
                        This is my own screenshot and it follows the content rules.
                      </Label>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {busy && (                <div className="space-y-2">
                  <Progress value={stage === 'compressing' ? compressPct : 100} className="h-2" />
                  <p className="text-sm text-muted-foreground">
                    {stage === 'compressing'
                      ? 'Compressing your screenshot for a faster upload\u2026'
                      : 'Posting your platinum to the gallery\u2026'}
                  </p>
                </div>
              )}

              {quotaBlocked ? (
                // A dead disabled button gives the visitor nowhere to go, so
                // swap it for the upgrade path instead.
                <div className="space-y-2">
                  <Button asChild className="w-full" size="lg">
                    <Link href="/pricing">
                      <Rocket className="mr-2 h-4 w-4" />
                      Upgrade for more uploads
                    </Link>
                  </Button>
                  <p className="text-center text-sm text-muted-foreground">
                    You&apos;ve used all {quota?.limit} uploads this month. Upgrade to keep
                    showcasing now, or come back when the allowance resets next month.
                  </p>
                </div>
              ) : (
                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={form.formState.isSubmitting || !isValid || !emailVerified}
                >
                  <UploadCloud className="mr-2" />
                  {submitLabel}
                </Button>
              )}

              {!isValid && !quotaBlocked && (
                <p className="text-center text-sm text-muted-foreground">
                  Fill in every field, add a screenshot and accept the content rules to
                  enable uploading.
                </p>
              )}
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
