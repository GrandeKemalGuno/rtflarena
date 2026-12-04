import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SEEN_KEY = "rtfl-entry-notice-seen";

// Shown once per visit (browser tab session) on whichever page the visitor lands on.
export function EntryNotice() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN_KEY)) return;
    } catch {
      // Storage blocked: still show the notice.
    }
    setOpen(true);
  }, []);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      try {
        sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        // Nothing to remember; the notice shows again on the next load.
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-notice-foreground/20 bg-notice text-notice-foreground sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl text-notice-foreground">Uyarı</DialogTitle>
          <DialogDescription className="text-center text-base font-semibold text-notice-foreground">
            Bu site tamamen eğlence amaçlıdır; gerçek para, Robux veya herhangi bir maddi ödül
            kazanılmaz/kaybedilmez
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:justify-center">
          <Button size="lg" onClick={() => handleOpenChange(false)}>
            Anladım, kapat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
