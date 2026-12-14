import { test, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { JSDOM } from "jsdom";
import { Login } from "../src/Login.tsx";
import { Trend } from "../src/charts.tsx";
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://127.0.0.1:5173",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback;
  }
  observe() {
    this.callback([{ contentRect: { width: 600 } }]);
  }
  disconnect() {}
};
const { render, fireEvent, waitFor, cleanup } =
  await import("@testing-library/react");
after(() => {
  cleanup();
  dom.window.close();
});
test("login collects email/password and never offers role assignment", async () => {
  let result;
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const input = JSON.parse(options.body);
    assert.equal(input.email, "viewer@example.test");
    assert.equal(input.role, undefined);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        user: {
          id: "viewer",
          role: "viewer",
          email: input.email,
          name: "Viewer",
        },
      }),
    };
  };
  try {
    const view = render(
      React.createElement(Login, {
        onLogin: (user) => {
          result = user;
        },
      }),
    );
    assert.equal(view.queryByLabelText("展示角色"), null);
    fireEvent.change(view.getByLabelText("電子郵件"), {
      target: { value: "viewer@example.test" },
    });
    fireEvent.change(view.getByLabelText("密碼"), {
      target: { value: "test-password-2026" },
    });
    fireEvent.submit(
      view.getByRole("button", { name: /登入工作台/ }).closest("form"),
    );
    await waitFor(() => assert.equal(result?.role, "viewer"));
    cleanup();
  } finally {
    globalThis.fetch = original;
  }
});
test("chart empty state and all-hidden legends communicate clearly", () => {
  const empty = render(React.createElement(Trend, { data: [] }));
  assert.ok(empty.getByText("此條件沒有圖表資料"));
  cleanup();
  const view = render(
    React.createElement(Trend, {
      data: [{ day: "2026-12-01", total: 10, errors: 2, latency: 50 }],
    }),
  );
  assert.ok(view.getByRole("img", { name: "每日日誌事件趨勢圖" }));
  fireEvent.click(
    view.getByRole("checkbox", { name: "日誌事件", exact: true }),
  );
  fireEvent.click(
    view.getByRole("checkbox", { name: "錯誤事件", exact: true }),
  );
  assert.ok(view.getByText("請至少勾選一個圖例以顯示資料"));
  cleanup();
});
