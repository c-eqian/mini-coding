/**
 * 首次运行时写入用户插件目录的示例插件。
 * 它们同时演示工具注册、命令注册与日志，用户可以直接打开文件照着改。
 *
 * 其中两个专门演示「需要代码」的能力：运行项目脚本、按约定推断相关测试。
 * 其余工作流（审查 / 测试 / 修复 / 重构）写在示例技能里，应用本身不含这些业务流程。
 */
export const EXAMPLE_PLUGINS: { fileName: string; content: string }[] = [
  {
    fileName: 'notes.js',
    content: `/**
 * 示例插件：把一句话追加到项目根目录的 NOTES.md。
 * 单文件插件，导出 name / version / description 与 activate(api)。
 */
module.exports = {
  name: '项目笔记',
  version: '1.0.0',
  description: '把一句话追加到项目里的 NOTES.md，并提供一个统计条数的命令',

  activate(api) {
    var FILE = 'NOTES.md'

    api.registerTool({
      name: 'append_note',
      description: '把一条笔记追加到项目根目录的 NOTES.md 末尾',
      // kind 决定是否需要用户确认：write 与 execute 都会先弹确认
      kind: 'write',
      parameters: {
        text: { type: 'string', description: '要记录的笔记内容', required: true }
      },
      async run(args, ctx) {
        var existing = ''
        try {
          existing = await ctx.readFile(FILE)
        } catch (error) {
          // 文件还不存在时从空内容开始
        }

        var line = '- ' + args.text
        var trimmed = existing.trim()
        await ctx.writeFile(FILE, trimmed ? trimmed + '\\n' + line + '\\n' : line + '\\n')
        ctx.log('追加了一条笔记')

        return '已写入 ' + FILE
      }
    })

    api.registerCommand({
      name: 'note-count',
      description: '统计 NOTES.md 里记了多少条',
      async run(args, ctx) {
        var content = ''

        try {
          content = await ctx.readFile(FILE)
        } catch (error) {
          return '还没有 ' + FILE
        }

        var count = content.split('\\n').filter(function (item) {
          return item.indexOf('- ') === 0
        }).length

        return FILE + ' 里有 ' + count + ' 条笔记'
      }
    })

    api.log('项目笔记插件已就绪')
  }
}
`
  },
  {
    fileName: 'run-script.js',
    content: `/**
 * 示例插件：只运行 package.json 里声明过的脚本。
 *
 * 相比直接执行任意命令，这个工具把范围收在项目自己的脚本上：
 * 先读 package.json 校验脚本名，再交给 ctx.runCommand 执行。
 * 声明 kind: 'execute' 之后，每次调用都会先请求用户确认。
 */
module.exports = {
  name: '运行脚本',
  version: '1.0.0',
  description: '只运行 package.json 里声明过的脚本，比任意命令更安全',

  activate(api) {
    async function readScripts(ctx) {
      var raw = await ctx.readFile('package.json')
      var parsed = JSON.parse(raw)
      return parsed.scripts || {}
    }

    async function packageManager(ctx) {
      try {
        await ctx.readFile('pnpm-lock.yaml')
        return 'pnpm'
      } catch (error) {
        return 'npm'
      }
    }

    api.registerTool({
      name: 'run_script',
      description: '运行 package.json 中声明过的脚本，返回命令输出',
      kind: 'execute',
      parameters: {
        name: { type: 'string', description: '脚本名，例如 test、lint', required: true }
      },
      async run(args, ctx) {
        var scripts = await readScripts(ctx)
        var names = Object.keys(scripts)

        if (names.indexOf(args.name) === -1) {
          return '没有这个脚本。可用：' + (names.join('、') || '（空）')
        }

        var manager = await packageManager(ctx)
        var output = await ctx.runCommand(manager + ' run ' + args.name, { timeoutMs: 120000 })
        ctx.log('运行脚本：' + args.name)

        return output
      }
    })

    api.registerCommand({
      name: 'scripts',
      description: '列出 package.json 里的脚本',
      async run(args, ctx) {
        var scripts = await readScripts(ctx)
        var names = Object.keys(scripts)

        if (names.length === 0) return '没有声明任何脚本'

        return names.map(function (name) {
          return '- ' + name + ' → ' + scripts[name]
        }).join('\\n')
      }
    })

    api.log('运行脚本插件已就绪')
  }
}
`
  },
  {
    fileName: 'affected-tests.js',
    content: `/**
 * 示例插件：按命名约定推断改动文件对应的测试文件。
 *
 * 只用 listDir 看目录、不做任何写入，kind 因此声明为 read，不需要确认。
 */
module.exports = {
  name: '相关测试',
  version: '1.0.0',
  description: '按命名约定推断改动文件对应的测试文件',

  activate(api) {
    function splitPath(path) {
      var normalized = String(path).split('\\\\').join('/')
      var parts = normalized.split('/')
      var file = parts.pop()
      return { dir: parts.join('/'), file: file }
    }

    function candidatesFor(path) {
      var split = splitPath(path)
      var dot = split.file.lastIndexOf('.')
      var base = dot > 0 ? split.file.slice(0, dot) : split.file
      var ext = dot > 0 ? split.file.slice(dot) : ''
      var dir = split.dir ? split.dir + '/' : ''

      return [
        dir + base + '.test' + ext,
        dir + base + '.spec' + ext,
        dir + '__tests__/' + base + '.test' + ext,
        'test/' + base + '.test' + ext,
        'tests/' + base + '.test' + ext
      ]
    }

    async function existsIn(ctx, candidate) {
      var split = splitPath(candidate)

      try {
        var entries = await ctx.listDir(split.dir || '.')
        return entries.some(function (entry) {
          return !entry.directory && entry.name === split.file
        })
      } catch (error) {
        return false
      }
    }

    api.registerTool({
      name: 'affected_tests',
      description: '给出这些源文件可能对应的测试文件（按常见命名约定推断，并确认文件存在）',
      kind: 'read',
      parameters: {
        paths: { type: 'string', description: '逗号分隔的源文件路径', required: true }
      },
      async run(args, ctx) {
        var inputs = String(args.paths)
          .split(',')
          .map(function (item) { return item.trim() })
          .filter(Boolean)

        if (inputs.length === 0) return '没有给出文件'

        var lines = []

        for (var index = 0; index < inputs.length; index += 1) {
          var path = inputs[index]
          var candidates = candidatesFor(path)
          var hit = null

          for (var i = 0; i < candidates.length; i += 1) {
            if (await existsIn(ctx, candidates[i])) {
              hit = candidates[i]
              break
            }
          }

          lines.push(hit ? '- ' + path + ' → ' + hit : '- ' + path + ' → 没有找到对应测试')
        }

        return lines.join('\\n')
      }
    })

    api.log('相关测试插件已就绪')
  }
}
`
  }
]
