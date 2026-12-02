import { describe, expect, it } from "vitest"
import { factItems, insightDetail, insightTitle, stepRate, weekLabel, type Insight } from "@/lib/dashboard"

const insight = (first: number, second: number, key: Insight["key"] = "fit"): Insight =>
  ({ key, groups: [{ label: "A", rate: first, total: 5 }, { label: "B", rate: second, total: 5 }] })

describe("stepRate", () => {
  const steps = [{ key: "submitted", value: 8 }, { key: "replied", value: 2 }, { key: "interview", value: 0 }, { key: "offer", value: 0 }] as const
  it("is the share of the previous step, and empty for the first or after an empty step", () => {
    expect([0, 1, 2, 3].map((index) => stepRate([...steps], index))).toEqual([null, 25, 0, null])
  })
})

describe("factItems", () => {
  it("shows dashes without data", () => {
    expect(factItems({ median_reply_days: null, reply_rate_month: null, reply_rate_last_month: null, waiting: 0 })).toEqual([
      { label: "Median time to first reply", value: "—" },
      { label: "Reply rate this month", value: "—" },
      { label: "Waiting for a reply", value: "0" },
    ])
  })
  it("shows the change against last month, up or down", () => {
    expect(factItems({ median_reply_days: 1, reply_rate_month: 40, reply_rate_last_month: 25, waiting: 3 })).toEqual([
      { label: "Median time to first reply", value: "1 day" },
      { label: "Reply rate this month", value: "40%", delta: "+15 pts vs last month", tone: "up" },
      { label: "Waiting for a reply", value: "3" },
    ])
    expect(factItems({ median_reply_days: 9, reply_rate_month: 10, reply_rate_last_month: 30, waiting: 0 })[1])
      .toEqual({ label: "Reply rate this month", value: "10%", delta: "-20 pts vs last month", tone: "down" })
    expect(factItems({ median_reply_days: 9, reply_rate_month: 30, reply_rate_last_month: 30, waiting: 0 })[1]).not.toHaveProperty("delta")
  })
})

describe("weekLabel", () => {
  it("reads the local Monday", () => {
    expect(weekLabel("2026-11-30")).toBe("Nov 30")
  })
})

describe("insightTitle", () => {
  it("compares the two reply rates in plain words", () => {
    expect(insightTitle(insight(38, 12))).toBe("Strong Fit roles reply 3.2× more")
    expect(insightTitle(insight(50, 4, "contact"))).toBe("Applications with a recruiter contact reply 13× more")
    expect(insightTitle(insight(30, 25, "ats"))).toBe("Resumes with a strong ATS match reply a bit more")
    expect(insightTitle(insight(20, 20))).toBe("Strong Fit roles reply at the same rate")
    expect(insightTitle(insight(20, 0))).toBe("Strong Fit roles are the only ones getting replies")
    expect(insightTitle(insight(0, 20))).toBe("Strong Fit roles have no replies yet")
    expect(insightTitle(insight(10, 30))).toBe("Strong Fit roles reply less often")
    expect(insightTitle(insight(25, 30))).toBe("Strong Fit roles reply a bit less")
  })
  it("explains what each comparison measures", () => {
    expect(insightDetail(insight(1, 1, "ats"))).toBe("Reply rate by how well the resume matched the posting.")
  })
})
