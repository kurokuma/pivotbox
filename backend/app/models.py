from __future__ import annotations

from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Table, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

indicator_tags = Table(
    "indicator_tags",
    Base.metadata,
    Column("indicator_id", ForeignKey("indicators.id"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id"), primary_key=True),
)


class Indicator(Base):
    __tablename__ = "indicators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    raw_value: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_value: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    extracted_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    suspicious_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    confidence_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    priority_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    tags: Mapped[list[Tag]] = relationship("Tag", secondary=indicator_tags, back_populates="indicators", lazy="joined")
    outgoing_relations: Mapped[list[IndicatorRelation]] = relationship(
        "IndicatorRelation",
        foreign_keys="IndicatorRelation.source_indicator_id",
        back_populates="source_indicator",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    incoming_relations: Mapped[list[IndicatorRelation]] = relationship(
        "IndicatorRelation",
        foreign_keys="IndicatorRelation.target_indicator_id",
        back_populates="target_indicator",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class Tag(Base):
    __tablename__ = "tags"
    __table_args__ = (UniqueConstraint("name", name="uq_tags_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    indicators: Mapped[list[Indicator]] = relationship(
        "Indicator", secondary=indicator_tags, back_populates="tags", lazy="selectin"
    )


class IndicatorRelation(Base):
    __tablename__ = "indicator_relations"
    __table_args__ = (
        UniqueConstraint("source_indicator_id", "target_indicator_id", name="uq_indicator_relations_pair"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    source_indicator_id: Mapped[int] = mapped_column(ForeignKey("indicators.id"), nullable=False, index=True)
    target_indicator_id: Mapped[int] = mapped_column(ForeignKey("indicators.id"), nullable=False, index=True)
    relation_type: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    source_indicator: Mapped[Indicator] = relationship(
        "Indicator", foreign_keys=[source_indicator_id], back_populates="outgoing_relations"
    )
    target_indicator: Mapped[Indicator] = relationship(
        "Indicator", foreign_keys=[target_indicator_id], back_populates="incoming_relations"
    )
