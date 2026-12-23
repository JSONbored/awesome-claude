import * as React from "react";
import { useRouter, type RouterHistory } from "@tanstack/react-router";

let watched = false;
let back = false;

/**
 * Whether the browser's Back or Forward button led to the address that is shown, and not a link.
 * A page learns it from its first visit on, also for a time when it is not shown.
 */
export function useWentBack() {
  const history: RouterHistory = useRouter().history;
  React.useEffect(() => {
    if (watched) return;
    watched = true;
    history.subscribe(({ action }) => {
      back = action.type !== "PUSH" && action.type !== "REPLACE";
    });
  }, [history]);
  return back;
}
