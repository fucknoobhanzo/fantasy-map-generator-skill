# Contributing

This document is the operational source of truth for branch, review, and
release management in this repository.

## Branch model

- `main` is the stable, releasable branch.
- Work is done on short-lived topic branches and merged through pull requests.
- Do not maintain a long-lived `develop` branch for this project.
- Keep one main topic per branch.

Use these branch prefixes:

```text
feat/<topic>       New functionality
fix/<topic>        Bug fix
docs/<topic>       Documentation-only change
chore/<topic>      Maintenance or upstream baseline update
```

Examples:

```text
feat/country-reference
fix/svg-label-parser
docs/update-readme
chore/update-azgaar-v1.125
```

The Azgaar checkout used for investigation is external to this repository and
must not be committed into this repository.

## Normal change workflow

From a clean `main` branch:

```powershell
git switch main
git pull --ff-only
git switch -c feat/<topic>
```

Before opening a pull request:

```powershell
node skill/fantasy-map-generator-skill/tests/test-scripts.mjs
python -X utf8 <path-to-quick_validate.py> `
  <repository-root>\skill\fantasy-map-generator-skill
git status --short
```

The pull request should explain the change, list the checks that passed, and
identify any Azgaar Release or command-catalog impact. Merge only after review
and successful checks. The merge target is `main`.

## Version tags

This repository uses Semantic Versioning tags:

```text
v<MAJOR>.<MINOR>.<PATCH>
```

Examples: `v0.1.0`, `v0.2.0`, `v0.2.1`, and `v0.3.0`.

- `MAJOR`: incompatible changes to the Skill contract or package layout.
- `MINOR`: new compatible capability or command family.
- `PATCH`: bug fix, documentation correction, or compatibility maintenance.

Tags are annotated and immutable for the normal release workflow. Do not move
an existing release tag. The v0.3.0 public-example assembly was a documented
one-time exception; future releases must follow the immutable-tag rule. Create
a tag only from the reviewed commit on `main`:

```powershell
git switch main
git pull --ff-only
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin main
git push origin v0.1.0
```

## Release records

Every release must record, in the GitHub Release notes and the repository's
baseline records when applicable:

- Skill version and tag;
- Azgaar Release tag and commit SHA;
- verification date;
- verified page commands and export formats;
- example cases and test results;
- known limitations and deferred work;
- breaking-change notes, if any.

For `v0.1.0`, the verified baseline is Azgaar Release `v1.124`, commit
`15853d2ab92aa1f3caf7ee65bfd6d9f90bdce18e`.

## Upstream updates

When updating the Azgaar baseline, use a dedicated branch such as
`chore/update-azgaar-v1.125`. Re-run source and page-level verification before
updating `release-baseline.md` or the command catalog. Do not silently replace
the baseline on `main`.

## Chinese guidance / 中文说明

- `main` 是稳定、可发布分支。
- 新功能、修复和文档修改使用短期分支，并通过 Pull Request 合并到 `main`。
- 不维护长期 `develop` 分支。
- 分支前缀使用 `feat/`、`fix/`、`docs/`、`chore/`。
- 正式版本使用不可移动的 SemVer Tag，例如 `v0.1.0`、`v0.2.0` 和 `v0.3.0`；v0.3.0 的公开案例整理是一次已记录的历史例外，后续版本继续遵守不可移动规则。
- 每个 Release 必须记录 Skill 版本、对应的 Azgaar Release、commit、验证日期、已验证命令、案例和已知限制。
- Azgaar 源码 checkout 位于仓库外部，不应提交到本仓库。

## Ownership and publishing

Creating a remote repository, pushing branches, creating tags, and publishing
GitHub Releases require explicit project-owner approval. A local commit or tag
must not be treated as permission to publish it publicly.
