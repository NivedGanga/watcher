from snitch import cli, service


def test_no_arguments_prints_help_without_loading_config(monkeypatch, capsys):
    def fail():
        raise AssertionError("help should not load configuration")

    monkeypatch.setattr(cli, "load", fail)
    assert cli.main([]) == 0
    captured = capsys.readouterr()
    assert "usage: snitch" in captured.out
    assert "install-service" in captured.out
    assert not captured.err


def test_unexpected_error_has_no_traceback_or_internal_details(monkeypatch, capsys):
    def fail():
        raise RuntimeError("internal diagnostic")

    monkeypatch.setattr(cli, "load", fail)
    assert cli.main(["status"]) == 1
    captured = capsys.readouterr()
    assert "couldn't complete" in captured.err
    assert "internal diagnostic" not in captured.err
    assert "Traceback" not in captured.err


def test_service_error_is_reported_without_traceback(monkeypatch, capsys):
    def fail(_argv):
        raise service.ServiceError("Could not start the background service.")

    monkeypatch.setattr(cli, "_main", fail)
    assert cli.main(["install-service"]) == 1
    assert capsys.readouterr().err.strip() == "Could not start the background service."
