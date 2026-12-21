import { useState } from "react";
import { Activity, Layers } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SavedTestTemplate } from "./appCore";
import { testCategoryLabelKey } from "./testVisuals";
import "./CalendarTestPicker.css";

type Props = {
  library: SavedTestTemplate[];
  batteries: SavedTestTemplate[];
  query: string;
  onQuery: (value: string) => void;
  loading: boolean;
  busy: boolean;
  onChoose: (test: SavedTestTemplate) => void;
};

export default function CalendarTestPicker({ library, batteries, query, onQuery, busy, loading, onChoose }: Props) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const [selected, setSelected] = useState(0);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = [
    { title: t("testsLibTab"), tests: library, Icon: Activity },
    { title: t("testsMineTab"), tests: batteries, Icon: Layers },
  ].map(group => ({
    ...group,
    tests: group.tests.filter(test => {
      if (test.status === "Archived") return false;
      if (!terms.length) return true;
      const text = [test.name, test.nameCn, test.category, t(testCategoryLabelKey(test.category || "")),
        test.testTemplateId, ...test.items.flatMap(item => [item.testName, item.testNameCn, item.unit])]
        .join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    }),
  }));
  const searching = terms.length > 0;
  const active = !loading && groups[selected].tests.length === 0 ? 1 - selected : selected;
  const empty = groups.every(group => !group.tests.length);
  return (
    <>
      <input className="libPickSearch" placeholder={t("testsSearchPlaceholder")}
        aria-label={t("testsSearchPlaceholder")} value={query}
        onChange={e => onQuery(e.target.value)} autoFocus />
      {!searching && (
        <div className="calendarTestTabs">
          {groups.map(({ title, tests }, index) => (
            <button type="button" key={title} disabled={!tests.length} aria-pressed={index === active}
              onClick={() => setSelected(index)}>{title} · {tests.length}</button>
          ))}
        </div>
      )}
      <div className="libPickList calendarTestResults" key={searching ? query : active}>
        {loading && <p className="mbHint" role="status">{t("testsLoading")}</p>}
        {!loading && empty && <p className="mbHint">{searching ? t("testsNoMatches") : t("testsNoneYet")}</p>}
        {groups.map(({ title, tests, Icon }, index) =>
          (searching || index === active) && tests.length > 0 && (
            <div className="calendarTestGroup" key={title}>
              {searching && <strong>{title} · {tests.length}</strong>}
              {tests.map(test => (
                <button key={test.testTemplateId} type="button" className="libPickCard"
                  disabled={busy} onClick={() => onChoose(test)}>
                  <span className="libPickCardIcon"><Icon size={19} /></span>
                  <span className="libPickCardInfo">
                    <strong>{zh && test.nameCn ? test.nameCn : test.name}</strong>
                    <small>{[test.category && t(testCategoryLabelKey(test.category)),
                      index === 0 ? test.items[0]?.unit : test.items.length + " " + t("testItems")]
                      .filter(Boolean).join(" · ")}</small>
                  </span>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </>
  );
}
