// Extracted from App.tsx (monolith split) — JSX verbatim; props threaded.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BookmarkPlus, Copy, Scissors, Trash2, X, Pencil, Eye, Send, Play } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./CalendarActionMenu.css";
import { formatCalendarLabel, isPastCalendarDate } from "./appCore";

export default function CalendarActionMenu({
  calendarActionMenu,
  closeCalendarActionMenu,
  copiedCalendarItem,
  copyCalendarAssignment,
  copyCalendarWorkout,
  deleteContentAssignment,
  deleteWorkout,
  getAssignmentDisplayName,
  localizedWorkoutName,
  pasteCalendarItemToDate,
  setCopiedCalendarItem,
  openWorkout,
  coachWorkout,
  editWorkout,
  reviewCalendarDraft,
  saveSessionToLibrary,
}: { [key: string]: any }) {
  const { t, i18n } = useTranslation(); const zh = i18n.language?.startsWith("zh");
  // The opener places the menu from a fixed height guess. Measure the real
  // menu and lift it clear of the screen edge and the phone's bottom nav, so
  // the last action (Delete) is never hidden.
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    let floor = window.innerHeight - 8;
    for (const nav of Array.from(document.querySelectorAll("nav"))) {
      const rect = nav.getBoundingClientRect();
      if (getComputedStyle(nav).position === "fixed" && rect.height > 0 && rect.bottom >= window.innerHeight - 2 && rect.top > window.innerHeight / 2) floor = Math.min(floor, rect.top - 8);
    }
    const bottom = calendarActionMenu.y + menu.offsetHeight;
    setLift(bottom > floor ? Math.min(bottom - floor, Math.max(0, calendarActionMenu.y - 8)) : 0);
  }, [calendarActionMenu]);
  return (
    <>
          <div
            className="calendarContextMenu"
            ref={menuRef}
            style={{
              left: calendarActionMenu.x,
              top: calendarActionMenu.y - lift,
            }}
            onClick={(event) => event.stopPropagation()}
            role="menu"
          >
            {calendarActionMenu.kind === "item" ? (
              <>
                <strong>
                  {calendarActionMenu.item.type === "workout"
                    ? localizedWorkoutName(calendarActionMenu.item.workout)
                    : getAssignmentDisplayName(calendarActionMenu.item.assignment)}
                </strong>
                {calendarActionMenu.item.type === "workout" && <>
                  <button type="button" role="menuitem" onClick={() => { openWorkout(calendarActionMenu.item.workout); closeCalendarActionMenu(); }}><Eye size={15} />{zh ? "查看 / 回顾" : "View / Review"}</button>
                  {coachWorkout && calendarActionMenu.item.workout.completionStatus !== "Completed" && !calendarActionMenu.item.workout.isDraft && <button type="button" role="menuitem" onClick={() => { coachWorkout(calendarActionMenu.item.workout); closeCalendarActionMenu(); }}><Play size={15} />{t(isPastCalendarDate(String(calendarActionMenu.item.workout.scheduledDate || "")) ? "coachLiveMenuPast" : "coachLiveMenu")}</button>}
                  {calendarActionMenu.item.workout.completionStatus !== "Completed" && <button type="button" role="menuitem" onClick={() => { editWorkout(calendarActionMenu.item.workout); closeCalendarActionMenu(); }}><Pencil size={15} />{zh ? "编辑本次训练" : "Edit this session"}</button>}
                  {saveSessionToLibrary && <button type="button" role="menuitem" onClick={() => { saveSessionToLibrary(calendarActionMenu.item.workout); closeCalendarActionMenu(); }}><BookmarkPlus size={15} />{zh ? "保存训练课" : "Save session"}</button>}
                  {calendarActionMenu.item.workout.isDraft && <button type="button" role="menuitem" onClick={() => { reviewCalendarDraft(calendarActionMenu.item.workout); closeCalendarActionMenu(); }}><Send size={15} />{zh ? "查看并发布" : "Review & publish"}</button>}
                </>}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (calendarActionMenu.item.type === "workout") {
                      copyCalendarWorkout(calendarActionMenu.item.workout, "copy");
                    } else {
                      copyCalendarAssignment(
                        calendarActionMenu.item.assignment,
                        "copy"
                      );
                    }
                    closeCalendarActionMenu();
                  }}
                >
                  <Copy size={15} aria-hidden="true" />
                  {zh ? "复制" : "Copy"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (calendarActionMenu.item.type === "workout") {
                      copyCalendarWorkout(calendarActionMenu.item.workout, "cut");
                    } else {
                      copyCalendarAssignment(
                        calendarActionMenu.item.assignment,
                        "cut"
                      );
                    }
                    closeCalendarActionMenu();
                  }}
                >
                  <Scissors size={15} aria-hidden="true" />
                  {zh ? "移动到其他日期" : "Move to another date"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dangerContextAction"
                  onClick={() => {
                    if (calendarActionMenu.item.type === "workout") {
                      void deleteWorkout(calendarActionMenu.item.workout);
                    } else {
                      void deleteContentAssignment(
                        calendarActionMenu.item.assignment
                      );
                    }
                    closeCalendarActionMenu();
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {zh ? "删除" : "Delete"}
                </button>
              </>
            ) : (
              <>
                <strong>{formatCalendarLabel(calendarActionMenu.date)}</strong>
                {copiedCalendarItem && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void pasteCalendarItemToDate(calendarActionMenu.date);
                      closeCalendarActionMenu();
                    }}
                  >
                    {copiedCalendarItem.action === "copy" ? (
                      <Copy size={15} aria-hidden="true" />
                    ) : (
                      <Scissors size={15} aria-hidden="true" />
                    )}
                    {zh ? "放到此日期" : "Place on this date"}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCopiedCalendarItem(null);
                    closeCalendarActionMenu();
                  }}
                >
                  <X size={15} aria-hidden="true" />
                  {zh ? "取消" : "Cancel"}
                </button>
              </>
            )}
          </div>
    </>
  );
}
