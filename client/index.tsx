import { useState, useCallback } from 'react';

interface SEOConfig {
  enabled: boolean;
  siteUrl: string;
  defaultTitle: string;
  defaultDescription: string;
}

interface SettingsProps {
  config: SEOConfig;
  onChange: (config: SEOConfig) => void;
}

export default function SEOSettings({ config, onChange }: SettingsProps) {
  const [localConfig, setLocalConfig] = useState<SEOConfig>(config);

  const update = useCallback(
    (patch: Partial<SEOConfig>) => {
      const next = { ...localConfig, ...patch };
      setLocalConfig(next);
      onChange(next);
    },
    [localConfig, onChange]
  );

  return (
    <div className="seo-settings">
      <style>{`
        .seo-settings {
          --seo-bg: #0c0c0f;
          --seo-surface: #16161a;
          --seo-border: #2a2a30;
          --seo-accent: #6ee7b7;
          --seo-accent-dim: #34d39920;
          --seo-text: #e4e4e7;
          --seo-text-dim: #71717a;
          --seo-danger: #f87171;
          --seo-radius: 10px;
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
          background: var(--seo-bg);
          color: var(--seo-text);
          padding: 28px;
          border-radius: var(--seo-radius);
          border: 1px solid var(--seo-border);
          max-width: 520px;
        }
        .seo-settings h2 {
          margin: 0 0 6px;
          font-size: 15px;
          font-weight: 600;
          letter-spacing: -0.3px;
          color: var(--seo-accent);
        }
        .seo-settings .subtitle {
          margin: 0 0 24px;
          font-size: 12px;
          color: var(--seo-text-dim);
        }
        .seo-field {
          margin-bottom: 18px;
        }
        .seo-field label {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          font-weight: 500;
          color: var(--seo-text-dim);
          text-transform: uppercase;
          letter-spacing: 0.8px;
          margin-bottom: 8px;
          cursor: pointer;
          user-select: none;
        }
        .seo-field label .icon {
          width: 14px;
          height: 14px;
          opacity: 0.5;
        }
        .seo-toggle {
          position: relative;
          width: 38px;
          height: 20px;
          flex-shrink: 0;
        }
        .seo-toggle input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        .seo-toggle .slider {
          position: absolute;
          inset: 0;
          background: var(--seo-border);
          border-radius: 20px;
          cursor: pointer;
          transition: background 0.2s;
        }
        .seo-toggle .slider::before {
          content: '';
          position: absolute;
          width: 14px;
          height: 14px;
          left: 3px;
          top: 3px;
          background: var(--seo-text-dim);
          border-radius: 50%;
          transition: transform 0.2s, background 0.2s;
        }
        .seo-toggle input:checked + .slider {
          background: var(--seo-accent-dim);
        }
        .seo-toggle input:checked + .slider::before {
          transform: translateX(18px);
          background: var(--seo-accent);
        }
        .seo-input {
          width: 100%;
          padding: 10px 14px;
          background: var(--seo-surface);
          border: 1px solid var(--seo-border);
          border-radius: 8px;
          color: var(--seo-text);
          font-family: inherit;
          font-size: 13px;
          outline: none;
          transition: border-color 0.2s;
          box-sizing: border-box;
        }
        .seo-input:focus {
          border-color: var(--seo-accent);
        }
        .seo-input::placeholder {
          color: var(--seo-text-dim);
          opacity: 0.5;
        }
        textarea.seo-input {
          resize: vertical;
          min-height: 72px;
          line-height: 1.5;
        }
        .seo-hint {
          margin-top: 6px;
          font-size: 11px;
          color: var(--seo-text-dim);
          opacity: 0.7;
        }
        .seo-status {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          background: ${localConfig.enabled ? 'var(--seo-accent-dim)' : 'transparent'};
          border: 1px solid ${localConfig.enabled ? 'var(--seo-accent)' : 'var(--seo-border)'};
          border-radius: 20px;
          font-size: 11px;
          color: ${localConfig.enabled ? 'var(--seo-accent)' : 'var(--seo-text-dim)'};
          margin-top: 20px;
        }
        .seo-status .dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: ${localConfig.enabled ? 'var(--seo-accent)' : 'var(--seo-text-dim)'};
          animation: ${localConfig.enabled ? 'pulse 2s infinite' : 'none'};
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>

      <h2>SEO Tool</h2>
      <p className="subtitle">分析页面 SEO、生成 Meta 标签、提取关键词</p>

      <div className="seo-field">
        <label>
          <span className="toggle">
            <span className="seo-toggle">
              <input
                type="checkbox"
                checked={localConfig.enabled}
                onChange={(e) => update({ enabled: e.target.checked })}
              />
              <span className="slider" />
            </span>
          </span>
          启用插件
        </label>
      </div>

      <div className="seo-field">
        <label>
          <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
          站点 URL
        </label>
        <input
          className="seo-input"
          type="url"
          placeholder="https://example.com"
          value={localConfig.siteUrl}
          onChange={(e) => update({ siteUrl: e.target.value })}
        />
        <p className="seo-hint">用于 Sitemap 和 Canonical URL 生成</p>
      </div>

      <div className="seo-field">
        <label>
          <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg>
          默认标题
        </label>
        <input
          className="seo-input"
          type="text"
          placeholder="My Site"
          value={localConfig.defaultTitle}
          onChange={(e) => update({ defaultTitle: e.target.value })}
        />
        <p className="seo-hint">SEO Meta 标签生成时的默认 title</p>
      </div>

      <div className="seo-field">
        <label>
          <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
          默认描述
        </label>
        <textarea
          className="seo-input"
          placeholder="网站的默认描述..."
          value={localConfig.defaultDescription}
          onChange={(e) => update({ defaultDescription: e.target.value })}
        />
        <p className="seo-hint">建议 120-160 字符</p>
      </div>

      <div className="seo-status">
        <span className="dot" />
        {localConfig.enabled ? '已启用' : '已禁用'}
      </div>
    </div>
  );
}
