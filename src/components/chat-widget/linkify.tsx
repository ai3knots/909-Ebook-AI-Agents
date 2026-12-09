import React from 'react';

const URL_SPLIT_REGEX = /((?:https?:\/\/|www\.)[^\s<>"')\]]+)/gi;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/** Turns web addresses inside a chat message into links that open in a new tab. */
export function linkifyText(text: string, linkClassName: string): React.ReactNode[] {
  return text.split(URL_SPLIT_REGEX).map((part, index) => {
    // split() with a capture group puts the matched URLs at the odd positions.
    if (index % 2 === 0) return part;
    const url = part.replace(TRAILING_PUNCTUATION, '');
    return (
      <React.Fragment key={index}>
        <a
          href={url.startsWith('www.') ? `https://${url}` : url}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClassName}
        >
          {url}
        </a>
        {part.slice(url.length)}
      </React.Fragment>
    );
  });
}
