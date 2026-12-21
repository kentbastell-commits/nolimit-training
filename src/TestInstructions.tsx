import "./TestInstructions.css";

// Store readable plain text so other clients can display the same instructions.
export default function TestInstructions({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="testInstructions">
      {text.trim().split(/\r?\n\s*\r?\n/).map((section, index) => {
        const [title, ...steps] = section.split(/\r?\n/);
        if (!steps.length || !steps.every(line => line.startsWith("• "))) {
          return <div key={index}>{section}</div>;
        }
        return (
          <div key={index}>
            <strong>{title}</strong>
            <ul>
              {steps.map((step, i) => <li key={i}>{step.slice(2)}</li>)}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
