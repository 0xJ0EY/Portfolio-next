import type { NextApiRequest, NextApiResponse } from "next";
import nodemailer from "nodemailer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "@/pages/api/contact";

// Never connects to an actual mail server
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));

const Input = { name: 'Test', email: 'test@example.com', message: 'Hello!' };

// This test isn't placed next to the source, because Next.js would turn every file within pages/ into a route
describe("contact API", () => {
  const verify = vi.fn();
  const sendMail = vi.fn();

  beforeEach(() => {
    verify.mockReset().mockResolvedValue(true);
    sendMail.mockReset().mockResolvedValue({});
    vi.mocked(nodemailer.createTransport).mockReset().mockReturnValue({ verify, sendMail } as never);

    vi.stubEnv('MAIL_SERVER', 'mail.example.com');
    vi.stubEnv('MAIL_PORT', '587');
    vi.stubEnv('MAIL_USER', 'user');
    vi.stubEnv('MAIL_PASS', 'password');

    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function request(method: string, body?: unknown): Promise<{ status: number, body: unknown }> {
    const json = vi.fn();
    const status = vi.fn((_code: number) => ({ json }));

    await handler({ method, body } as NextApiRequest, { status } as unknown as NextApiResponse);

    expect(status).toHaveBeenCalledOnce();
    expect(json).toHaveBeenCalledOnce();

    return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
  }

  it("sends the message to my inbox", async () => {
    expect(await request('POST', Input)).toEqual({ status: 200, body: { message: 'Message processed' } });

    expect(nodemailer.createTransport).toHaveBeenCalledExactlyOnceWith({
      host: 'mail.example.com',
      port: 587,
      auth: { user: 'user', pass: 'password' }
    });

    expect(sendMail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      from: '"test@example.com" <contact@joeyderuiter.me>',
      to: 'contact@joeyderuiter.me',
      text: 'Hello!'
    }));
  });

  it.each([
    ["with", 'Example', 'Test <test@example.com> from Example'],
    ["without", '', 'Test <test@example.com>']
  ])("mentions the sender in the subject %s a company", async (_, company, subject) => {
    await request('POST', { ...Input, company });

    expect(sendMail.mock.calls[0][0].subject.trim()).toBe(subject);
  });

  it.each([
    ['name', ''],
    ['name', undefined],
    ['email', ''],
    ['email', 'invalid'],
    ['message', ''],
    ['message', undefined]
  ])("doesn't send a message when the %s is %j", async (field, value) => {
    const response = await request('POST', { ...Input, [field]: value });

    expect(response.status).not.toBe(200);
    expect(response.body).toEqual({ error: { [field]: expect.arrayContaining([expect.any(String)]) } });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("reports that the mail server can't be reached", async () => {
    const error = new Error("offline");
    verify.mockRejectedValue(error);

    expect(await request('POST', Input)).toEqual({ status: 500, body: { error: 'Unable to send email' } });
    expect(sendMail).not.toHaveBeenCalled();
    // The only trace of a message that got lost
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it("reports that the message can't be sent", async () => {
    sendMail.mockRejectedValue(new Error("rejected"));

    expect(await request('POST', Input)).toEqual({ status: 500, body: { error: 'Unable to send email' } });
  });

  it.each(['GET', 'PUT'])("doesn't support %s requests", async (method) => {
    expect(await request(method, Input)).toEqual({ status: 404, body: { error: 'Page not found' } });
    expect(sendMail).not.toHaveBeenCalled();
  });
});
