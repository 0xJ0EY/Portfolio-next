// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import ContactView from "./ContactView";

const Input = { name: 'Test', email: 'test@example.com', company: '', message: 'Hello!' };

describe("ContactView", () => {
  const fetch = vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);

    openView(createDesktop(), '/Applications/Contact.app', ContactView);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function getInput(name: string): HTMLInputElement {
    return screen.getByPlaceholderText<HTMLInputElement>(name);
  }

  function getSubmitButton(): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>("button", { name: "Send" });
  }

  function fillIn(input: Partial<typeof Input>): void {
    for (const [name, value] of Object.entries(input)) {
      const placeholder = name.charAt(0).toUpperCase() + name.slice(1);
      fireEvent.change(getInput(placeholder), { target: { value } });
    }
  }

  async function submit(): Promise<void> {
    await act(async () => { fireEvent.click(getSubmitButton()); });
  }

  it("focuses the first field", () => {
    expect(document.activeElement).toBe(getInput('Name'));
  });

  it("can only be sent when the required fields are filled in", () => {
    expect(getSubmitButton().disabled).toBe(true);

    fillIn({ name: Input.name, email: Input.email });
    expect(getSubmitButton().disabled).toBe(true);

    fillIn({ message: Input.message });
    expect(getSubmitButton().disabled).toBe(false);

    fillIn({ email: 'invalid' });
    expect(getSubmitButton().disabled).toBe(true);
  });

  it("sends the message and clears the form", async () => {
    fetch.mockResolvedValue(new Response());
    fillIn(Input);
    await submit();

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/contact', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual(Input);

    expect(screen.getByText("An email has been sent to my inbox!")).toBeDefined();
    expect(getInput('Message').value).toBe('');
    expect(getInput('Message').disabled).toBe(false);
  });

  it("keeps the message when the server can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetch.mockRejectedValue(new Error("offline"));
    fillIn(Input);
    await submit();

    expect(screen.queryByText("An email has been sent to my inbox!")).toBeNull();
    expect(getInput('Message').value).toBe(Input.message);
    expect(getInput('Message').disabled).toBe(false);
  });

  it("keeps the message when the server responds with an error", async () => {
    fetch.mockResolvedValue(new Response(null, { status: 500 }));
    fillIn(Input);
    await submit();

    expect(screen.queryByText("An email has been sent to my inbox!")).toBeNull();
    expect(getInput('Message').value).toBe(Input.message);
    expect(getInput('Message').disabled).toBe(false);
  });

  it("can be corrected after submitting an invalid email", async () => {
    fillIn({ ...Input, email: 'invalid' });
    fireEvent.submit(getSubmitButton());

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText("Please enter a valid email.")).toBeDefined();
    expect(getInput('Email').disabled).toBe(false);

    fetch.mockResolvedValue(new Response());
    fillIn({ email: Input.email });
    await submit();

    expect(fetch).toHaveBeenCalledOnce();
    expect(screen.queryByText("Please enter a valid email.")).toBeNull();
  });
});
