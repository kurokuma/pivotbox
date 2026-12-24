from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Indicator, IndicatorRelation, Tag, indicator_tags
from app.schemas import IndicatorNetworkResponse, NetworkEdge, NetworkNode
from app.services.relationship_builder import extract_iocs_from_text

# Expansion stops here so a hub indicator cannot produce an unreadable graph.
# Starting indicators are always returned, even when there are more than this.
MAX_NETWORK_NODES = 400
# A tag on more indicators than this ("c2 panel") describes a category rather
# than a connection, so it is not followed.
MAX_BRIDGE_TAG_USAGE = 30

EdgeMap = dict[tuple[int, int], set[str]]


def build_network(
    db: Session,
    start_ids: list[int],
    *,
    depth: int,
    via_tags: bool = False,
    max_nodes: int = MAX_NETWORK_NODES,
) -> IndicatorNetworkResponse:
    """Follow saved and embedded relations up to `depth` steps from the starting indicators.

    Relations are followed whatever tags the indicators carry. With `via_tags`,
    two indicators sharing a specific tag also count as one step apart.
    """
    edges = _collect_edges(db)
    neighbours: dict[int, set[int]] = defaultdict(set)
    for source_id, target_id in edges:
        neighbours[source_id].add(target_id)
        neighbours[target_id].add(source_id)

    members_by_tag = _collect_bridge_tags(db) if via_tags else {}
    for members in members_by_tag.values():
        for member_id in members:
            neighbours[member_id].update(members)

    depth_by_id = dict.fromkeys(start_ids, 0)
    frontier = list(depth_by_id)
    truncated = False
    for step in range(1, depth + 1):
        found = sorted({other for current in frontier for other in neighbours[current]} - depth_by_id.keys())
        room = max(0, max_nodes - len(depth_by_id))
        truncated = truncated or len(found) > room
        frontier = found[:room]
        depth_by_id.update(dict.fromkeys(frontier, step))

    indicators = (
        db.scalars(select(Indicator).where(Indicator.id.in_(depth_by_id)).order_by(Indicator.created_at.desc()))
        .unique()
        .all()
    )
    return IndicatorNetworkResponse(
        nodes=[
            NetworkNode(
                id=indicator.id,
                normalized_value=indicator.normalized_value,
                type=indicator.type,
                note=indicator.note,
                created_at=indicator.created_at,
                updated_at=indicator.updated_at,
                tags=indicator.tags,
                depth=depth_by_id[indicator.id],
            )
            for indicator in sorted(indicators, key=lambda item: depth_by_id[item.id])
        ],
        edges=[
            NetworkEdge(source_id=source_id, target_id=target_id, relation_types=sorted(relation_types))
            for (source_id, target_id), relation_types in sorted(edges.items())
            if source_id in depth_by_id and target_id in depth_by_id
        ],
        truncated=truncated,
        bridge_tags=sorted(
            name for name, members in members_by_tag.items() if len(members & depth_by_id.keys()) > 1
        ),
    )


def _collect_bridge_tags(db: Session) -> dict[str, set[int]]:
    members_by_tag: dict[str, set[int]] = defaultdict(set)
    for name, indicator_id in db.execute(
        select(Tag.name, indicator_tags.c.indicator_id).join(indicator_tags, indicator_tags.c.tag_id == Tag.id)
    ):
        members_by_tag[name].add(indicator_id)
    return {name: members for name, members in members_by_tag.items() if 2 <= len(members) <= MAX_BRIDGE_TAG_USAGE}


def _collect_edges(db: Session) -> EdgeMap:
    edges: EdgeMap = defaultdict(set)

    def connect(left_id: int, right_id: int, relation_type: str) -> None:
        if left_id != right_id:
            edges[(min(left_id, right_id), max(left_id, right_id))].add(relation_type)

    for relation in db.execute(
        select(
            IndicatorRelation.source_indicator_id,
            IndicatorRelation.target_indicator_id,
            IndicatorRelation.relation_type,
        )
    ):
        connect(relation.source_indicator_id, relation.target_indicator_id, relation.relation_type)

    rows = db.execute(select(Indicator.id, Indicator.raw_value, Indicator.normalized_value)).all()
    ids_by_value: dict[str, list[int]] = defaultdict(list)
    for row in rows:
        ids_by_value[row.normalized_value].append(row.id)

    for same_value_ids in ids_by_value.values():
        for other_id in same_value_ids[1:]:
            connect(same_value_ids[0], other_id, "same value")

    for row in rows:
        for ioc in extract_iocs_from_text(row.raw_value, row.normalized_value):
            for related_id in ids_by_value.get(ioc.normalized_value, ()):
                connect(row.id, related_id, "embedded")

    return edges
