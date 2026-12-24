import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Indicator
from app.schemas import IndicatorCreate
from app.services.indicator_service import create_indicator, serialize_indicator
from app.services.relationship_builder import create_manual_relation


class IntakeTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        self.db = Session(engine, autoflush=False)
        self.addCleanup(self.db.close)

    def test_url_saves_its_host_with_the_intake_tags(self):
        for url, host, host_type in (
            ("https://example.test/path", "example.test", "domain"),
            ("http://192.0.2.10:1234/path", "192.0.2.10", "ipv4"),
        ):
            with self.subTest(url=url):
                result = create_indicator(
                    self.db,
                    IndicatorCreate(raw_value=url, note="Source report", tags=[" Case-A "], register_url_host=True),
                )
                self.assertEqual(result.note, "Source report")
                related = next(related for related in result.related_indicators if related.normalized_value == host)
                self.assertEqual(related.type, host_type)
                self.assertEqual(related.tag_names, ["case-a"])

    def test_url_reuses_a_previously_saved_host(self):
        host = create_indicator(self.db, IndicatorCreate(raw_value="example.test", note="Host analysis", tags=["old"]))
        payload = IndicatorCreate(raw_value="https://example.test/path", tags=["new"], register_url_host=True)
        url = create_indicator(self.db, payload)
        retried = create_indicator(self.db, payload)

        self.assertEqual(url.id, retried.id)
        related = next(related for related in retried.related_indicators if related.id == host.id)
        self.assertEqual(related.tag_names, ["new", "old"])
        self.assertEqual(self.db.get(Indicator, host.id).note, "Host analysis")

    def test_link_saves_sample_tags_without_changing_source_tags(self):
        created = create_indicator(self.db, IndicatorCreate(raw_value="https://example.test", tags=["case-a"]))
        source = self.db.get(Indicator, created.id)
        sample_hash = "a1" * 32
        sample = create_manual_relation(self.db, source, sample_hash, ["family-example", " case-A "])
        updated = serialize_indicator(source, self.db)

        self.assertEqual([tag.name for tag in updated.tags], ["case-a"])
        related = next(related for related in updated.related_indicators if related.id == sample.id)
        self.assertEqual(related.relation_type, "manual")
        self.assertEqual(related.tag_names, ["case-a", "family-example"])

    def test_host_tag_limit_rejects_the_intake_without_partial_saves(self):
        create_indicator(
            self.db,
            IndicatorCreate(raw_value="example.test", tags=[f"tag-{index}" for index in range(50)]),
        )
        with self.assertRaises(HTTPException) as error:
            create_indicator(
                self.db,
                IndicatorCreate(raw_value="https://example.test/path", tags=["extra"], register_url_host=True),
            )
        self.assertEqual(error.exception.status_code, 422)
        self.db.rollback()
        self.assertEqual(self.db.scalars(select(Indicator.normalized_value)).all(), ["example.test"])
