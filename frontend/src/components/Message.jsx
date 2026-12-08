import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const markdownComponents = {
  // Wide agent tables (forecasts, allocations) scroll horizontally instead of breaking the layout.
  table: (props) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
  a: (props) => <a {...props} target="_blank" rel="noreferrer" />,
};

export default function Message({ message, onRetry }) {
  if (message.role === "user") {
    return (
      <div className="message user">
        <div className="bubble">{message.content}</div>
      </div>
    );
  }

  if (message.error) {
    return (
      <div className="message assistant">
        <div className="error-box" role="alert">
          <span>{message.content}</span>
          <button className="secondary" onClick={() => onRetry(message)}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="message assistant">
      <div className="markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {message.content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
