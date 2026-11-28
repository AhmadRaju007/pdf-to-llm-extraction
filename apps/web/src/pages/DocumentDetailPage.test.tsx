import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fail,
  makeDetail,
  makeValue,
  mockApi,
  ok,
  renderAt,
} from "@/test-utils";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn<(m: string) => void>(),
    error: vi.fn<(m: string) => void>(),
  },
}));
import { toast } from "sonner";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const TEXT = "Invoice INV-9 total 100.00 on 2025-01-05";

function detailWithValues() {
  return makeDetail({
    version: {
      ...makeDetail().version,
      parsedText: TEXT,
      warnings: [
        {
          code: "instruction_like_text",
          message:
            'The text contains wording that looks like an instruction: "ignore previous"',
        },
      ],
    },
    values: [
      makeValue({
        id: "v-approved",
        field: "vendor",
        label: "Vendor",
        value: "Acme",
        evidence: "Acme",
        state: "approved",
        review: {
          id: "r1",
          decision: "approved",
          correctedValue: null,
          note: null,
          createdAt: "",
          carriedFromReviewId: null,
        },
      }),
      makeValue({
        id: "v-changed",
        field: "issue_date",
        label: "Issue date",
        value: "2025-02-09",
        evidence: "2025-01-05",
        evidenceStart: 30,
        evidenceEnd: 40,
        changeReason: "value_changed",
        previous: {
          valueId: "p1",
          version: 1,
          value: "2025-01-05",
          evidence: "2025-01-05",
          gap: null,
          review: {
            id: "r0",
            decision: "corrected",
            correctedValue: "2025-01-06",
            note: "typo",
            createdAt: "",
            carriedFromReviewId: null,
          },
        },
      }),
      makeValue({
        id: "v-gap",
        field: "due_date",
        label: "Due date",
        value: null,
        evidence: null,
        gap: {
          code: "not_found",
          reason: "No due date appears in the text.",
          rejectedEvidence: "Net 30 days",
        },
      }),
    ],
    summary: {
      changed: 1,
      carriedOver: 1,
      pending: 2,
      approved: 1,
      corrected: 0,
      gaps: 1,
      baselineVersion: 1,
    },
  });
}

function serve(detail = detailWithValues()) {
  return mockApi((url) =>
    ok(
      url.searchParams.get("version") === "1"
        ? { ...detail, isCurrent: false, currentVersion: 2 }
        : detail,
    ),
  );
}

describe("DocumentDetailPage", () => {
  it("lists needs-review values first and shows the summary line", async () => {
    serve();
    renderAt("/documents/doc-1");
    const items = within(
      await screen.findByRole("list", { name: "Values" }),
    ).getAllByRole("listitem");
    const labels = items.map((li) => li.getAttribute("aria-label"));
    expect(labels).toEqual(["Issue date", "Due date", "Vendor"]);
    expect(
      screen.getByText(/1 changed since v1, 1 carried over/),
    ).toBeInTheDocument();
  });

  it("shows a gap as Not found with its reason and rejected quote", async () => {
    serve();
    renderAt("/documents/doc-1");
    const gap = await screen.findByRole("listitem", { name: "Due date" });
    expect(within(gap).getByText("Not found")).toBeInTheDocument();
    expect(
      within(gap).getByText("No due date appears in the text."),
    ).toBeInTheDocument();
    expect(within(gap).getByText("Net 30 days")).toBeInTheDocument();
  });

  it("shows the previous value, previous review and change reason for a changed value", async () => {
    serve();
    renderAt("/documents/doc-1");
    const box = await screen.findByTestId("changed-issue_date");
    expect(box).toHaveTextContent("Changed since v1");
    expect(box).toHaveTextContent(
      "The value is different from the earlier version.",
    );
    expect(box).toHaveTextContent("Previous value: 2025-01-05");
    expect(box).toHaveTextContent(
      "Previous review: Corrected to 2025-01-06. Note: typo",
    );
  });

  it("shows the parse warnings banner", async () => {
    serve();
    renderAt("/documents/doc-1");
    expect(
      await screen.findByText(
        /The text contains wording that looks like an instruction: "ignore previous"/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Parse warnings/)).toBeInTheDocument();
  });

  it("highlights the selected value quote in the parsed text with <mark>", async () => {
    serve();
    renderAt("/documents/doc-1");
    fireEvent.click(await screen.findByRole("listitem", { name: "Issue date" }));
    const mark = document.querySelector("mark");
    expect(mark?.textContent).toBe("2025-01-05");
    expect(screen.getByLabelText("Parsed document text").textContent).toBe(
      TEXT,
    );
  });

  it("shows the older version read-only: no review buttons and ?version=1 is requested", async () => {
    const spy = serve();
    renderAt("/documents/doc-1?version=1");
    await screen.findByText(/older version/);
    expect(
      screen.queryByRole("button", { name: /^(Approve|Correct) / }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Upload new version" }),
    ).not.toBeInTheDocument();
    expect(String(spy.mock.calls[0]?.[0])).toContain(
      "/documents/doc-1?version=1",
    );
  });

  it("shows approve and correct buttons on the current extracted version", async () => {
    serve();
    renderAt("/documents/doc-1");
    expect(
      await screen.findByRole("button", { name: "Approve Issue date" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Correct Issue date" })).toBeEnabled();
  });

  it("shows Retry only when the current version failed", async () => {
    const failed = makeDetail({
      version: {
        ...makeDetail().version,
        status: "failed",
        errorCode: "llm_timeout",
        errorMessage: "timed out after 60s",
      },
    });
    mockApi(() => ok(failed));
    const { unmount } = renderAt("/documents/doc-1");
    expect(
      await screen.findByRole("button", { name: "Retry extraction" }),
    ).toBeInTheDocument();
    expect(screen.getByText("timed out after 60s")).toBeInTheDocument();
    unmount();

    serve();
    renderAt("/documents/doc-1");
    await screen.findByRole("heading", { name: "acme.pdf" });
    expect(
      screen.queryByRole("button", { name: "Retry extraction" }),
    ).not.toBeInTheDocument();
  });

  it("prints the failure message once, with the code", async () => {
    const message =
      "The PDF is password-protected. Remove the password and upload it again.";
    mockApi(() =>
      ok(
        makeDetail({
          version: {
            ...makeDetail().version,
            status: "failed",
            errorCode: "parse_failed",
            errorMessage: message,
          },
        }),
      ),
    );
    renderAt("/documents/doc-1");
    await screen.findByRole("alert");
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(screen.queryByText(/instead of a scan/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Server message/)).not.toBeInTheDocument();
    expect(screen.getByText("Code: parse_failed")).toBeInTheDocument();
  });

  it("falls back to the text for the code when there is no message", async () => {
    mockApi(() =>
      ok(
        makeDetail({
          version: {
            ...makeDetail().version,
            status: "failed",
            errorCode: "llm_timeout",
            errorMessage: null,
          },
        }),
      ),
    );
    renderAt("/documents/doc-1");
    expect(await screen.findByText(/took too long to answer/)).toBeInTheDocument();
  });

  it("falls back to the text for the code when the message is blank", async () => {
    mockApi(() =>
      ok(
        makeDetail({
          version: {
            ...makeDetail().version,
            status: "failed",
            errorCode: "llm_timeout",
            errorMessage: "  ",
          },
        }),
      ),
    );
    renderAt("/documents/doc-1");
    expect(await screen.findByText(/took too long to answer/)).toBeInTheDocument();
  });

  it("retry posts to /retry", async () => {
    const failed = makeDetail({
      version: {
        ...makeDetail().version,
        status: "failed",
        errorCode: "llm_timeout",
      },
    });
    const spy = mockApi((url, init) =>
      init?.method === "POST"
        ? ok(
            {
              documentId: "doc-1",
              versionId: "x",
              version: 2,
              status: "queued",
            },
            202,
          )
        : ok(failed),
    );
    renderAt("/documents/doc-1");
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry extraction" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const post = spy.mock.calls.find((c) => c[1]?.method === "POST");
    expect(String(post?.[0])).toMatch(/\/documents\/doc-1\/retry$/);
  });

  it("shows the network error message when the API is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<() => Promise<Response>>(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    renderAt("/documents/doc-1");
    expect(await screen.findByText(/Cannot reach the API/)).toBeInTheDocument();
  });
});

describe("ReviewDialog", () => {
  it("posts the approve body", async () => {
    const spy = mockApi((url, init) =>
      init?.method === "POST" ? ok({}, 201) : ok(detailWithValues()),
    );
    renderAt("/documents/doc-1");
    fireEvent.click(
      await screen.findByRole("button", { name: "Correct Issue date" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const post = spy.mock.calls.find((c) => c[1]?.method === "POST");
    expect(String(post?.[0])).toMatch(/\/values\/v-changed\/review$/);
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      decision: "approved",
    });
  });

  it("posts the corrected body with note and shows the server message on 409", async () => {
    const message =
      "This document has a newer version (v3). Reviews can only be added to the current version.";
    const spy = mockApi((url, init) =>
      init?.method === "POST"
        ? fail(409, "version_not_current", message)
        : ok(detailWithValues()),
    );
    renderAt("/documents/doc-1");
    fireEvent.click(
      await screen.findByRole("button", { name: "Correct Issue date" }),
    );
    fireEvent.change(await screen.findByLabelText("Corrected value"), {
      target: { value: "2025-03-01" },
    });
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "per email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent(message);
    expect(toast.error).toHaveBeenCalledWith(message, expect.anything());
    const post = spy.mock.calls.find((c) => c[1]?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      decision: "corrected",
      correctedValue: "2025-03-01",
      note: "per email",
    });
  });
});
