import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MqttExplorerPanel } from "@/app/termux/mqtt-explorer-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it("does not connect or publish on mount and only sends explicit typed commands", async () => {
  const id = "a".repeat(32)
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const input = JSON.parse(String(init?.body))
    const body = JSON.parse(input.content)
    expect(input.action).toBe("mqtt-explorer")
    if (input.name === "subscribe") return { ok: true, json: async () => ({ version: 1, id, filter: body.filter, state: "listening", messages: [], dropped: 0 }) }
    if (input.name === "publish") {
      expect(body).toEqual({topic:"demo/cmd",payload:"ON",qos:0,retain:false})
      return { ok: true, json: async () => ({version:1,published:true,topic:body.topic,qos:0,retain:false}) }
    }
    throw Error("unexpected")
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MqttExplorerPanel available />)
  expect(fetcher).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText("Topic"), {target:{value:"demo/cmd"}})
  fireEvent.change(screen.getByLabelText("Payload"), {target:{value:"ON"}})
  fireEvent.click(screen.getByRole("button",{name:"Publish",exact:true}))
  await screen.findByText(/Sent · QoS 0/)
  fireEvent.click(screen.getByRole("button",{name:"Subscribe",exact:true}))
  await screen.findByRole("button",{name:"Disconnect"})
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it("blocks subscribe and publish while the broker is stopped", () => {
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  render(<MqttExplorerPanel available={false} />)
  fireEvent.change(screen.getByLabelText("Topic"), {target:{value:"demo/cmd"}})
  expect((screen.getByRole("button",{name:"Subscribe",exact:true}) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button",{name:"Publish",exact:true}) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
})
