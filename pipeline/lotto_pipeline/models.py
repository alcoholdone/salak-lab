"""Pydantic v2 models matching schemas/*.schema.json."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

DrawStatus = Literal["scheduled", "partial", "final", "unverified"]


class DrawRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draw_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: DrawStatus = "final"
    first: str = Field(pattern=r"^(\d{6}|)$")
    front3: list[str] = Field(default_factory=list)
    last3: list[str] = Field(default_factory=list)
    last2: str = Field(pattern=r"^(\d{2}|)$")
    sources: list[str] = Field(default_factory=list)
    note: str | None = None

    @field_validator("front3", "last3")
    @classmethod
    def validate_three_digits(cls, values: list[str]) -> list[str]:
        for v in values:
            if len(v) != 3 or not v.isdigit():
                raise ValueError(f"Expected 3-digit string, got {v!r}")
        return values

    def to_schema_dict(self) -> dict:
        data = self.model_dump(exclude_none=True)
        return data


class FullDrawRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draw_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    first: str = Field(pattern=r"^\d{6}$")
    near1: list[str] = Field(default_factory=list)
    second: list[str] = Field(default_factory=list)
    third: list[str] = Field(default_factory=list)
    fourth: list[str] = Field(default_factory=list)
    fifth: list[str] = Field(default_factory=list)
    front3: list[str] = Field(default_factory=list)
    last3: list[str] = Field(default_factory=list)
    last2: str = Field(pattern=r"^\d{2}$")
    sources: list[str] = Field(default_factory=list)

    @field_validator("near1", "second", "third", "fourth", "fifth")
    @classmethod
    def validate_six_digits(cls, values: list[str]) -> list[str]:
        for v in values:
            if len(v) != 6 or not v.isdigit():
                raise ValueError(f"Expected 6-digit string, got {v!r}")
        return values

    @field_validator("front3", "last3")
    @classmethod
    def validate_full_three_digits(cls, values: list[str]) -> list[str]:
        for v in values:
            if len(v) != 3 or not v.isdigit():
                raise ValueError(f"Expected 3-digit string, got {v!r}")
        return values

    def all_six_digit_winners(self) -> list[str]:
        """Return all 168 6-digit winning numbers (1st + near1 + 2nd..5th)."""
        return [self.first, *self.near1, *self.second, *self.third, *self.fourth, *self.fifth]

    def to_schema_dict(self) -> dict:
        return self.model_dump()


class CalendarDraw(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draw_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    is_rescheduled: bool = False
    reason: str | None = None


class YearCalendar(BaseModel):
    model_config = ConfigDict(extra="forbid")

    year: int
    draws: list[CalendarDraw]

    def to_schema_dict(self) -> dict:
        return {
            "year": self.year,
            "draws": [d.model_dump(exclude_none=True) for d in self.draws],
        }


class TopItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    number: str
    score: float = Field(ge=0, le=100)
    stats_score: float = Field(ge=0, le=100)
    consensus_score: float = Field(ge=0, le=100)
    signals: dict[str, float]
    last_seen_date: str | None = None
    gap: int | None = None
    mean_gap: float | None = None
    sources: list[str] = Field(default_factory=list)


class PositionalDigit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    digit: str = Field(pattern=r"^\d$")
    score: float = Field(ge=0, le=100)


class PositionTop(BaseModel):
    model_config = ConfigDict(extra="forbid")

    position: int = Field(ge=1, le=6)
    label: str
    digits: list[PositionalDigit]


class BacktestMetric(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draws_evaluated: int = Field(ge=0)
    hits_top5: int = Field(ge=0)
    hit_rate: float = Field(ge=0, le=1)
    baseline_rate: float = Field(ge=0, le=1)


class Weights(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stats: float = Field(ge=0, le=1)
    consensus: float = Field(ge=0, le=1)


class PrizePredictions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    last2: list[TopItem]
    last3: list[TopItem]
    front3: list[TopItem]
    first6: list[TopItem]
    first6_positional: list[PositionTop]
    tier1to5: list[TopItem]
    tier1to5_positional: list[PositionTop]


class BacktestSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    last2: BacktestMetric
    last3: BacktestMetric
    front3: BacktestMetric
    tier1to5: BacktestMetric


class PredictionRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draw_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    generated_at: str
    model_version: str
    weights: Weights
    prizes: PrizePredictions
    backtest: BacktestSummary


class DataIndex(BaseModel):
    model_config = ConfigDict(extra="forbid")

    generated_at: str
    last_final_draw: str | None
    next_draw: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    next_draw_rescheduled_reason: str | None = None
    available_years: list[int]
    total_draws: int = Field(ge=0)
    latest_prediction_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
