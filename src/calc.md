---
title: 关于演算
---

irinquia的演算是很简单的按值调用ANF, 加上必要的模态, 区域, 以及协议系统. 不过演算的目的只是数学合法性, 而具体实现需要讲究效率, 所以同一样东西在演算里的定义/lowering和实现里的样子完全没有关系, 可能一样, 也可能不一样.

这只是个说明性文档, 所以很多平凡的东西就不展示了: 任何一个受过训练的读者都应该能平凡地补全它们~~, 而未受训练的读者写出来了也得先训练才能读懂~~.

## 基础演算

比起裸的LC, ANF提供了天然的顺序语义, 在语言里有模态这种怎么都忽略不掉顺序的东西的时候能提供点清晰的视角.

基础演算就是标准的ANF, 这里省略了那些好补全而不影响下面介绍演算的部分:

```irqmath
$(define (defsyn name vars hands) ...)  ;; TODO

$(defsyn {Type} #'({A} {B}) #'(bot {A + B} {A $to B})) \
$(defsyn {Value} #'({v} {Name x} {Expr e}) #'({x} {$inl v} {$inr v} (elam {x} {e}))) \
$(defsyn {Expr} #'({e} {Value v} {Name x}) #'({v} (elet {x} {e_1} {e_2}) (app {v_1} {v_2}) (eelim {v} {x_1} {e_1} {x_2} {e_2}) {$absurd v} {$fix v}))
```

类型规则就是很朴素的STLC:

```irqmath
$(defrule {v-var}
    {x: A $in $Gamma}
    ---
    (: Gamma |-v {x: A}))
$(defrule {v-inl}
    (: Gamma |-v {v: A})
    ---
    (: Gamma |-v {$inl v: A + B}))
$(defrule {v-inr}
    (: Gamma |-v {v: B})
    ---
    (: Gamma |-v {$inr v: A + B}))
$(defrule {v-lam}
    (: Gamma {x: A} |- {e: B})
    ---
    (: Gamma |-v (elam {x} {e}) {A $to B}))
$(defrule {t-let}
    (: Gamma |- {e_1: A}) (: Gamma {x: A} |- {e_2: B})
    ---
    (: Gamma |- (elet {x} {e_1} {e_2}) {B}))
$(defrule {t-app}
    (: Gamma |-v {v_1: A $to B}) (: Gamma |-v {v_2: A})
    ---
    (: Gamma |- (app {v_1} {v_2}) {B}))
$(defrule {t-elim}
    (: Gamma |-v {v: A + B}) (: Gamma {x_1: A} |- {e_1: C}) (: Gamma {x_2: B} |- {e_2: C})
    ---
    (: Gamma |- (eelim {v} {x_1} {e_1} {x_2} {e_2}) {C}))
$(defrule {t-absurd}
    (: Gamma |-v {v: $bot})
    ---
    (: Gamma |- {$absurd v: A}))
$(defrule {t-fix}
    (: Gamma |-v {v: A $to A})
    ---
    (: Gamma |- {$fix v: A}))
```

(手写rule即使满嘴糖也好麻烦 x_x (吐着白沫超小声bb))

还有一条比较特别的联通值和表达式的规则:

```irqmath
$(defrule {t-val}
    (: Gamma |-v {v: A})
    ---
    (: Gamma |- {v: A}))
```

区分值和表达式在之后的证明里会有点用.

## 值世界: 模态和区域

irinquia的模态和相关想法源于granule的模态系统, 但这种用纯模态追踪引用的系统要求精细的别名追踪, 复杂的限制(资源分配不得复制/必须传线性token), 以及会限制灵活和简单的类型推导. 所以irinquia的引用切成了更简单的内置ref类型和区域系统, 代价是需要有个特权的ref类型, 以及引用/值的区别不能代数化.

另外, irinquia的模态选择了类型内生的风格, 主要原因是irinquia目前只关心用量模态, 而工程直觉上用量模态就是类型自己的本征属性; 也有一点审美私货: 反正没标模态的类型也得有一套规则, 那何不直接让所有类型都有模态呢? 不过其实还是逃不掉外置的模态标注, 这里使用$A @ m$表示一个类型现在具有的模态, [可以证明, 在irinquia的演算里, 这个记号只会被直接套在最外层类型上, 等价于在变量使用上标模态]{.来源请求}.

irinquia的演算里仅有的用量模态是$\{0, 1\}\times\{0, 1, \omega\}$, 分别表示用量的下界与上界: 是否必须使用, 还能使用几次. $(1, 0)$这个奇怪用量保留不仅为了对称性, 更重要的是有别的机制能用到.

有这么几个定义起来很无趣的运算:

```irqmath
(l_1, u_1) $meet (l_2, u_2) = (max(l_1, l_2), min(u_1, u_2)) \
(l_1, u_1) $lte (l_2, u_2) = l_2 $lte l_1 $land u_1 $lte u_2 \
use(l, 0) = error, use(l, 1) = (0, 0), use(l, $omega) = (0, $omega) \
discharged(l, u) = (l = 0)
```

类型的模态计算规则也很朴素:

```irqmath
tyMod($bot) = (0, $omega), tyMod(A + B) = tyMod(A) $meet tyMod(B), tyMod(A $(to {m}) B) = m
```

带了模态的类型判断不再能用一个简单的上下文决定, 这里选择的是输入-输出风格: $\Gamma_1 \vdash e: A \dashv \Gamma_2$, 表示环境$\Gamma_1$中求值完$e$后剩下的环境是$Gamma_2$. 枯燥无味地列一下比较平凡的那部分规则:

```irqmath
$(defrule {t-sub}
    (: {$Gamma_1} |- {e: A} -| {$Gamma_2}) {$Gamma_2 $lte $Gamma'_2}
    ---
    (: {$Gamma_1} |- {e: A} -| {$Gamma'_2}))
$(defrule {v-var}
    {use(tyMod(A)) = m}
    ---
    (: Gamma, {x: A} |-v {x: A} -| Gamma, {x: A @ m}))
$(defrule {t-let}
    (: {$Gamma_1} |- {e_1: A} -| {$Gamma_2})
    (:
```

## 行为世界: 签名和袋鼠

## ~~两大世界体系的对话~~

## 细节, 和脏东西

~~细节本身就是脏东西 (x)~~

irinquia有套其实演算里不怎么喜欢说的kind/type2 subtyping, 因为使用范围窄而且很固定所以不会出事: $Sig_x <: Type <: Unsized$. 递归类型的自引用其实就是这么解决的: 在递归类型里, 其自身的kind是Unsized, 所以不让直接递归.
