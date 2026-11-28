no_stuck_queued_or_extracting|SELECT count(*) FROM document_versions WHERE status IN ('queued','extracting')
no_duplicate_values_or_runs|SELECT (SELECT count(*) FROM (SELECT 1 FROM extracted_values GROUP BY version_id, field HAVING count(*) > 1) a) + (SELECT count(*) FROM (SELECT 1 FROM extraction_runs GROUP BY version_id, attempt HAVING count(*) > 1) b)
runs_equal_attempt|SELECT count(*) FROM document_versions v WHERE (SELECT count(*) FROM extraction_runs r WHERE r.version_id = v.id) <> v.attempt
extracted_has_all_fields|SELECT count(*) FROM document_versions v JOIN documents d ON d.id = v.document_id WHERE v.status = 'extracted' AND (SELECT count(*) FROM extracted_values x WHERE x.version_id = v.id) <> CASE d.type::text WHEN 'invoice' THEN 5 WHEN 'lease' THEN 5 ELSE 6 END
no_open_run_on_non_extracting|SELECT count(*) FROM extraction_runs r JOIN document_versions v ON v.id = r.version_id WHERE r.finished_at IS NULL AND v.status <> 'extracting'
