import { useEffect, useState } from "react";
import { getCapacity, type Capacity } from "./api";

const REFRESH_MS = 5000;

export function useCapacity(status: string) {
  const [capacity, setCapacity] = useState<Capacity | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (document.hidden) return;
      getCapacity(controller.signal)
        .then(setCapacity)
        .catch(() => {
          if (!controller.signal.aborted) setCapacity(null);
        });
    };

    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [status]);

  return capacity;
}
