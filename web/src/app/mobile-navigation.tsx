import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../shared/ui/button";
import { Navigation } from "./navigation";

export function MobileNavigation() {
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 960px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <Dialog.Root open={isOpen} onOpenChange={setOpen}>
      <Dialog.Trigger
        render={<Button variant="ghost" className="mobile-only" aria-label="Open navigation" />}
      >
        <Menu />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-30 bg-black/60" />
        <Dialog.Popup className="fixed inset-y-0 left-0 z-40 w-[min(88vw,300px)] bg-sidebar">
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Navigation
            onNavigate={() => setOpen(false)}
            closeButton={
              <Dialog.Close className="ml-auto control ghost" aria-label="Close navigation">
                <X />
              </Dialog.Close>
            }
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
