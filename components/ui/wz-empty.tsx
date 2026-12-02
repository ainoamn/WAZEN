"use client";

import type { ReactNode } from "react";

type Props = {
  icon?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function WzEmpty({ icon, title, text, action, className = "" }: Props) {
  return (
    <div className={`wz-empty${className ? ` ${className}` : ""}`}>
      {icon ? <div className="wz-empty__icon">{icon}</div> : null}
      <strong>{title}</strong>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}
